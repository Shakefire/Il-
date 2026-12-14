import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../services/notification_router.dart';
import '../services/notification_sound_service.dart';
import 'device_token_registrar.dart';
import 'ile_firebase_options.dart';

const String _prefsTokenKey = 'ile_fcm_token';
const String _prefsEnabledKey = 'ile_push_enabled';

typedef PushDeepLinkHandler = void Function(String deepLink);

/// Top-level background message handler required by Firebase Messaging.
/// Runs in an isolated background engine when push arrives while app is terminated/backgrounded.
@pragma('vm:entry-point')
Future<void> ileFirebaseMessagingBackgroundHandler(RemoteMessage message) async {
  debugPrint('[IlePush] Background message received: ${message.messageId}');
  // System handles channel notification and custom sound (booking_chime.mp3) natively.
}

/// Production FCM push messaging service for Ilé Mobile.
/// Handles:
/// - Android + iOS push registration and token lifecycle
/// - Custom booking sound notification channel integration
/// - Soft opt-in permission flow and status queries
/// - Foreground, background, and terminated push reception
/// - Safe deep-link navigation on user tap (never auto-navigates in foreground)
class PushMessagingService {
  PushMessagingService({
    required DeviceTokenRegistrar registrar,
    GlobalKey<ScaffoldMessengerState>? scaffoldMessengerKey,
    PushDeepLinkHandler? onDeepLink,
  })  : _registrar = registrar,
        _scaffoldMessengerKey = scaffoldMessengerKey,
        _onDeepLink = onDeepLink;

  final DeviceTokenRegistrar _registrar;
  final GlobalKey<ScaffoldMessengerState>? _scaffoldMessengerKey;
  final PushDeepLinkHandler? _onDeepLink;

  bool _initialized = false;
  bool _firebaseReady = false;
  bool _openHandlersAttached = false;
  String? _currentToken;
  StreamSubscription<String>? _tokenRefreshSub;
  StreamSubscription<RemoteMessage>? _foregroundSub;
  StreamSubscription<RemoteMessage>? _openedSub;
  VoidCallback? _onForegroundInboxHint;

  bool get isFirebaseReady => _firebaseReady;
  bool get isConfigured => IleFirebaseOptions.isConfigured;
  String? get currentToken => _currentToken;

  /// Optional hook so inbox store can refresh immediately on FG push.
  set onForegroundInboxHint(VoidCallback? cb) => _onForegroundInboxHint = cb;

  /// Safe to call on cold start — initializes Firebase SDK without prompting for permission.
  Future<bool> initialize() async {
    if (_initialized) return _firebaseReady;
    _initialized = true;

    final FirebaseOptions? options = IleFirebaseOptions.currentPlatform();
    if (options == null) {
      IleFirebaseOptions.logSkipReason();
      return false;
    }

    try {
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp(options: options);
      }
      _firebaseReady = true;

      // Register top-level background handler (native mobile only).
      // main.dart may already have registered it; Firebase tolerates a single handler.
      if (!kIsWeb) {
        FirebaseMessaging.onBackgroundMessage(ileFirebaseMessagingBackgroundHandler);
      }

      // Always listen for notification taps so BG → foreground works even before
      // soft-enable / token sync completes.
      await _attachOpenHandlers();

      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final bool wasEnabled = prefs.getBool(_prefsEnabledKey) == true;

      // Check current OS authorization state
      final NotificationSettings existing =
          await FirebaseMessaging.instance.getNotificationSettings();
      final bool alreadyAuthorized =
          existing.authorizationStatus == AuthorizationStatus.authorized ||
              existing.authorizationStatus == AuthorizationStatus.provisional;

      if (wasEnabled || alreadyAuthorized) {
        await _attachListeners();
        await _syncTokenQuietly();
        if (alreadyAuthorized && !wasEnabled) {
          await prefs.setBool(_prefsEnabledKey, true);
        }
      }

      // Defer cold-start tap handling until after the first frame so GoRouter /
      // splash session restore can honor NotificationRouter.pendingDestination.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        unawaited(_consumeInitialMessage());
      });
      return true;
    } catch (err, stack) {
      debugPrint('[IlePush] Firebase init failed (no-op): $err');
      debugPrint('$stack');
      _firebaseReady = false;
      return false;
    }
  }

  /// Get current OS notification authorization status.
  Future<AuthorizationStatus> getPermissionStatus() async {
    if (!_firebaseReady) {
      final bool ready = await initialize();
      if (!ready) return AuthorizationStatus.notDetermined;
    }
    try {
      final NotificationSettings settings =
          await FirebaseMessaging.instance.getNotificationSettings();
      return settings.authorizationStatus;
    } catch (_) {
      return AuthorizationStatus.notDetermined;
    }
  }

  /// Check whether push notifications are active and enabled by user.
  Future<bool> isPushEnabled() async {
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    final bool stored = prefs.getBool(_prefsEnabledKey) == true;
    if (!stored) return false;
    final AuthorizationStatus status = await getPermissionStatus();
    return status == AuthorizationStatus.authorized ||
        status == AuthorizationStatus.provisional;
  }

  /// Re-sync device token on login against the authenticated user account.
  Future<void> syncAfterLogin() async {
    if (!_firebaseReady) {
      await initialize();
    }
    if (!_firebaseReady) return;
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    final bool wasEnabled = prefs.getBool(_prefsEnabledKey) == true;
    final NotificationSettings settings =
        await FirebaseMessaging.instance.getNotificationSettings();
    final bool authorized =
        settings.authorizationStatus == AuthorizationStatus.authorized ||
            settings.authorizationStatus == AuthorizationStatus.provisional;
    if (!wasEnabled && !authorized) return;
    await _attachOpenHandlers();
    await _attachListeners();
    await _syncTokenQuietly();
  }

  /// Automatically enable push notifications by default on application launch.
  /// If the user has not explicitly disabled notifications, requests OS permission
  /// and establishes device token registration with booking sound enabled.
  Future<PushEnableResult> autoEnableByDefault() async {
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final bool? explicitlyDisabled = prefs.getBool(_prefsEnabledKey);
      if (explicitlyDisabled == false) {
        return PushEnableResult.denied;
      }
      return await enableAfterUserAction();
    } catch (_) {
      return PushEnableResult.failed;
    }
  }

  /// User-gesture entry point (e.g. from Soft Permission Sheet or Settings).
  Future<PushEnableResult> enableAfterUserAction() async {
    if (!_firebaseReady) {
      final bool ready = await initialize();
      if (!ready) {
        return PushEnableResult.unavailable;
      }
    }

    try {
      final NotificationSettings settings =
          await FirebaseMessaging.instance.requestPermission(
        alert: true,
        badge: true,
        sound: true,
        provisional: false,
      );

      if (settings.authorizationStatus == AuthorizationStatus.denied) {
        final SharedPreferences prefs = await SharedPreferences.getInstance();
        await prefs.setBool(_prefsEnabledKey, false);
        return PushEnableResult.denied;
      }

      await FirebaseMessaging.instance
          .setForegroundNotificationPresentationOptions(
        alert: false, // In-app notification banner handles foreground presentation
        badge: true,
        sound: false,
      );

      await _attachOpenHandlers();
      await _attachListeners();
      final String? token = await FirebaseMessaging.instance.getToken();
      if (token == null || token.isEmpty) {
        debugPrint('[IlePush] getToken returned null after permission grant');
        return PushEnableResult.noToken;
      }

      await _registerToken(token);
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_prefsEnabledKey, true);

      // Default booking sound to ON on first successful permission grant
      // (only if the user has never explicitly set a preference).
      const String soundKey = 'ile_booking_sound_enabled';
      if (!prefs.containsKey(soundKey)) {
        await prefs.setBool(soundKey, true);
      }

      return PushEnableResult.enabled;
    } catch (err) {
      debugPrint('[IlePush] enable failed: $err');
      return PushEnableResult.failed;
    }
  }

  /// Toggle push off from Settings without losing OS capability.
  Future<void> disablePush() async {
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_prefsEnabledKey, false);
    final String? token = _currentToken ?? await _readStoredToken();
    if (token != null && token.isNotEmpty) {
      try {
        await _registrar.revoke(token);
      } catch (err) {
        debugPrint('[IlePush] revoke token on disable failed: $err');
      }
    }
  }

  /// Clear token registration on logout so notifications do not leak between users.
  Future<void> clearOnLogout() async {
    final String? token = _currentToken ?? await _readStoredToken();
    if (token != null && token.isNotEmpty) {
      try {
        await _registrar.revoke(token);
      } catch (err) {
        debugPrint('[IlePush] revoke on logout failed: $err');
      }
    }
    _currentToken = null;
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    await prefs.remove(_prefsTokenKey);
  }

  Future<void> dispose() async {
    await _tokenRefreshSub?.cancel();
    await _foregroundSub?.cancel();
    await _openedSub?.cancel();
  }

  Future<void> _attachOpenHandlers() async {
    if (_openHandlersAttached || kIsWeb) return;
    _openHandlersAttached = true;
    _openedSub ??=
        FirebaseMessaging.onMessageOpenedApp.listen(_handleOpenedMessage);
  }

  Future<void> _attachListeners() async {
    await _attachOpenHandlers();

    _tokenRefreshSub ??=
        FirebaseMessaging.instance.onTokenRefresh.listen((String token) {
      unawaited(_registerToken(token));
    });

    _foregroundSub ??= FirebaseMessaging.onMessage.listen((RemoteMessage msg) {
      final String title = msg.notification?.title ??
          msg.data['title']?.toString() ??
          'New booking request';
      final String body = msg.notification?.body ??
          msg.data['body']?.toString() ??
          'A guest wants to book your property.';
      final String? deepLink = _extractDeepLink(msg);
      final String? bookingId = msg.data['bookingId']?.toString();

      // Trigger audible chime for booking alert
      final String event = (msg.data['event'] ?? '').toString().toUpperCase();
      final bool isBooking = event.contains('BOOKING') ||
          event.contains('REQUEST') ||
          title.toLowerCase().contains('booking');
      if (isBooking) {
        NotificationSoundService.instance.playBookingChime(eventId: bookingId ?? msg.messageId);
      }

      // Notify inbox store to refresh unread badge and notification center
      _onForegroundInboxHint?.call();

      // Display non-intrusive in-app banner with actionable tap (clears bottom dock)
      final ScaffoldMessengerState? messenger = _scaffoldMessengerKey?.currentState;
      if (messenger != null) {
        messenger.hideCurrentSnackBar();
        messenger.showSnackBar(
          SnackBar(
            backgroundColor: const Color(0xFF0B5D45),
            margin: const EdgeInsets.fromLTRB(16, 0, 16, 92),
            content: Row(
              children: <Widget>[
                const Icon(Icons.notifications_active_rounded, color: Colors.white, size: 22),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        title,
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 14,
                          color: Colors.white,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      if (body.isNotEmpty)
                        Text(
                          body,
                          style: const TextStyle(
                            fontSize: 13,
                            color: Color(0xFFE6F4EF),
                          ),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                    ],
                  ),
                ),
              ],
            ),
            action: deepLink != null && deepLink.isNotEmpty
                ? SnackBarAction(
                    label: 'View',
                    textColor: const Color(0xFFD4AF37), // Gold accent
                    onPressed: () => _onDeepLink?.call(deepLink),
                  )
                : null,
            behavior: SnackBarBehavior.floating,
            duration: const Duration(seconds: 6),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          ),
        );
      }
    });
  }

  Future<void> _consumeInitialMessage() async {
    try {
      final RemoteMessage? initial =
          await FirebaseMessaging.instance.getInitialMessage();
      if (initial != null) {
        _handleOpenedMessage(initial);
      }
    } catch (err) {
      debugPrint('[IlePush] getInitialMessage failed: $err');
    }
  }

  void _handleOpenedMessage(RemoteMessage msg) {
    debugPrint(
      '[IlePush] user opened notification id=${msg.messageId} '
      'dataKeys=${msg.data.keys.join(",")}',
    );
    final String link = _extractDeepLink(msg) ?? '/inbox';
    _onDeepLink?.call(link);
  }

  /// Resolve a stable in-app path from FCM data (+ optional notification fields).
  String? _extractDeepLink(RemoteMessage msg) {
    final Map<String, dynamic> data = Map<String, dynamic>.from(msg.data);
    final String event =
        (data['event'] ?? data['type'] ?? '').toString();
    final String? bookingId = data['bookingId']?.toString() ??
        data['entityId']?.toString() ??
        data['entity_id']?.toString();
    String? explicit = data['deepLink']?.toString() ??
        data['deep_link']?.toString() ??
        data['link']?.toString() ??
        data['route']?.toString();

    // Upgrade list-only guest/host links when a booking id is present in data.
    final String pathOnly = (explicit ?? '').split('?').first.trim();
    final bool isListOnly = pathOnly.isEmpty ||
        pathOnly == '/trips' ||
        pathOnly == '/bookings' ||
        pathOnly == '/host/dashboard' ||
        pathOnly == '/host';
    if (bookingId != null && bookingId.isNotEmpty && isListOnly) {
      final bool isHostEvent = event.startsWith('HOST_') ||
          event.contains('REQUEST_RECEIVED') ||
          pathOnly.startsWith('/host');
      explicit = isHostEvent
          ? '/host/reservations/$bookingId'
          : '/bookings/status/$bookingId';
    }

    return NotificationRouter.resolveDestination(
      deepLink: explicit,
      entityType: data['entityType']?.toString() ?? data['entity_type']?.toString(),
      entityId: bookingId,
      eventType: event.isEmpty ? null : event,
      data: data,
    );
  }

  Future<void> _syncTokenQuietly() async {
    try {
      final String? token = await FirebaseMessaging.instance.getToken();
      if (token != null && token.isNotEmpty) {
        await _registerToken(token);
      } else {
        debugPrint('[IlePush] quiet sync: token empty');
      }
    } catch (err) {
      debugPrint('[IlePush] quiet token sync failed: $err');
    }
  }

  Future<void> _registerToken(String token) async {
    final String platform = _resolvePlatform();
    await _registrar.register(
      token: token,
      platform: platform,
      provider: 'fcm',
    );
    _currentToken = token;
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefsTokenKey, token);
    debugPrint(
      '[IlePush] token registered platform=$platform len=${token.length}',
    );
  }

  Future<String?> _readStoredToken() async {
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    return prefs.getString(_prefsTokenKey);
  }

  String _resolvePlatform() {
    if (kIsWeb) return 'web';
    if (defaultTargetPlatform == TargetPlatform.iOS) return 'ios';
    return 'android';
  }
}

enum PushEnableResult {
  enabled,
  denied,
  unavailable,
  noToken,
  failed,
}
