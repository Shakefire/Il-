import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../core/api/api_client.dart';
import '../core/api/ile_api.dart';
import '../core/constants/app_routes.dart';
import '../core/push/device_token_registrar.dart';
import '../core/push/push_messaging_service.dart';
import '../core/services/notification_router.dart';
import '../core/services/notification_sound_service.dart';
import '../core/state/notification_inbox_store.dart';
import '../core/state/search_session.dart';
import '../core/state/session_store.dart';
import '../core/state/wishlist_store.dart';
import '../core/uploads/durable_upload_queue.dart';
import 'app_router.dart';
import 'app_theme.dart';

/// Root Ilé mobile application — guest marketplace + auth UI.
class IleApp extends StatefulWidget {
  IleApp({
    super.key,
    GoRouter? router,
    ApiClient? apiClient,
    PushMessagingService? pushMessaging,
  })  : _injectedRouter = router,
        _apiClient = apiClient ?? ApiClient(),
        _injectedPush = pushMessaging;

  final GoRouter? _injectedRouter;
  final ApiClient _apiClient;
  final PushMessagingService? _injectedPush;

  @override
  State<IleApp> createState() => _IleAppState();
}

class _IleAppState extends State<IleApp> {
  final GlobalKey<ScaffoldMessengerState> _scaffoldMessengerKey =
      GlobalKey<ScaffoldMessengerState>();
  late final IleApi _api = IleApi(widget._apiClient);
  late final SessionStore _sessionStore = SessionStore(_api);
  late final GoRouter _router =
      widget._injectedRouter ?? createAppRouter(sessionStore: _sessionStore);
  late final DeviceTokenRegistrar _deviceTokenRegistrar =
      DeviceTokenRegistrar(_api);
  late final NotificationInboxStore _inboxStore = NotificationInboxStore(_api);
  late final PushMessagingService _pushMessaging = widget._injectedPush ??
      PushMessagingService(
        registrar: _deviceTokenRegistrar,
        scaffoldMessengerKey: _scaffoldMessengerKey,
        onDeepLink: _handlePushDeepLink,
      );
  late final SearchSession _searchSession = SearchSession();
  late final WishlistStore _wishlistStore = WishlistStore();
  late final DurableUploadQueue _uploadQueue = DurableUploadQueue(api: _api);

  @override
  void initState() {
    super.initState();
    _inboxStore.attach();
    _wishlistStore.attachApi(_api);
    _wishlistStore.load();
    _uploadQueue.hydrate();
    // Cold start: enable push notifications by default on startup
    _pushMessaging.initialize().then((_) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _pushMessaging.autoEnableByDefault();
      });
    });
    _pushMessaging.onForegroundInboxHint = () {
      _inboxStore.refresh(limit: 1);
    };
    _sessionStore.onBeforeLogout = _pushMessaging.clearOnLogout;
    _sessionStore.addListener(_handleSessionChanged);
    _handleSessionChanged();
  }

  bool _wasAuthenticated = false;

  void _handleSessionChanged() {
    final bool authed = _sessionStore.isAuthenticated;
    _inboxStore.setAuthenticated(authed);
    if (authed && !_wasAuthenticated) {
      _pushMessaging.syncAfterLogin();
      _wishlistStore.load();
    } else if (!authed && _wasAuthenticated) {
      _pushMessaging.clearOnLogout();
      _wishlistStore.load();
    }
    _wasAuthenticated = authed;

    // If a push notification arrived during cold-start session restore and we are
    // now authenticated, resume the pending destination without losing session.
    if (_sessionStore.hasCompletedInitialRestore && authed) {
      final String? pending = NotificationRouter.pendingDestination;
      if (pending != null && pending.isNotEmpty) {
        NotificationRouter.clearPendingDestination();
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted) return;
          try {
            _router.go(pending);
          } catch (_) {
            _router.go(AppRoutes.notificationsTab);
          }
        });
      }
    }
  }

  void _handlePushDeepLink(String deepLink) {
    try {
      final String destination = NotificationRouter.resolveDestination(
        deepLink: deepLink,
      );
      // Always stash first so splash / auth restore can resume after restore completes.
      NotificationRouter.preservePendingDestination(destination);
      if (_sessionStore.isRestoringSession ||
          !_sessionStore.hasCompletedInitialRestore) {
        debugPrint(
          '[IlePush] deferred deep link until session restore completes: $destination',
        );
        return;
      }
      if (!_sessionStore.isAuthenticated) {
        _router.go(
          '${AppRoutes.login}?returnTo=${Uri.encodeComponent(destination)}',
        );
        return;
      }
      NotificationRouter.clearPendingDestination();
      _router.go(destination);
    } catch (_) {
      try {
        _router.go(AppRoutes.notificationsTab);
      } catch (_) {
        // Deep link is best-effort — never crash on bad payloads.
      }
    }
  }

  @override
  void dispose() {
    _sessionStore.removeListener(_handleSessionChanged);
    _pushMessaging.dispose();
    _inboxStore.dispose();
    _sessionStore.dispose();
    widget._apiClient.dispose();
    _searchSession.dispose();
    _wishlistStore.dispose();
    _uploadQueue.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        Provider<ApiClient>.value(value: widget._apiClient),
        Provider<IleApi>.value(value: _api),
        ChangeNotifierProvider<SessionStore>.value(value: _sessionStore),
        ChangeNotifierProvider<NotificationInboxStore>.value(
          value: _inboxStore,
        ),
        Provider<DeviceTokenRegistrar>.value(value: _deviceTokenRegistrar),
        Provider<PushMessagingService>.value(value: _pushMessaging),
        ChangeNotifierProvider<SearchSession>.value(value: _searchSession),
        ChangeNotifierProvider<WishlistStore>.value(value: _wishlistStore),
        ChangeNotifierProvider<DurableUploadQueue>.value(value: _uploadQueue),
      ],
      child: Listener(
        behavior: HitTestBehavior.translucent,
        onPointerDown: (_) {
          NotificationSoundService.instance.unlockWebAudio();
        },
        child: MaterialApp.router(
          title: 'Ilé',
          debugShowCheckedModeBanner: false,
          theme: AppTheme.light,
          scaffoldMessengerKey: _scaffoldMessengerKey,
          routerConfig: _router,
        ),
      ),
    );
  }
}
