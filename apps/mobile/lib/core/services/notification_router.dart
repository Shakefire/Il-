import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../constants/app_routes.dart';

/// Central Notification Router for Ilé Mobile.
/// Resolves in-app notification taps, external push payloads, and web/email deep links
/// to their canonical in-app screens with authentication preservation.
class NotificationRouter {
  const NotificationRouter._();

  static String? _pendingDestination;

  /// Preserved route if a notification is tapped while signed out.
  static String? get pendingDestination => _pendingDestination;

  static void clearPendingDestination() {
    _pendingDestination = null;
  }

  /// Stash a destination for post-login resume (push / cold start).
  static void preservePendingDestination(String destination) {
    if (destination.isEmpty) return;
    _pendingDestination = destination;
  }

  /// Resolve notification payload or deep link into an actionable target route.
  static String resolveDestination({
    String? deepLink,
    String? entityType,
    String? entityId,
    String? eventType,
    Map<String, dynamic>? data,
    bool isHostContext = false,
    String fallback = AppRoutes.notificationsTab,
  }) {
    try {
      if (deepLink != null && deepLink.isNotEmpty) {
        final String? mapped = _mapDeepLink(deepLink, fallback: fallback);
        if (mapped != null) return mapped;
      }

      final String resolvedEntity = entityType?.toLowerCase() ?? '';
      final String targetId = entityId ??
          data?['bookingId']?.toString() ??
          data?['entityId']?.toString() ??
          '';

      final String upperEvent = (eventType ?? '').toUpperCase();
      if (upperEvent.contains('PAYOUT') ||
          upperEvent.contains('WITHDRAWAL') ||
          upperEvent.contains('WALLET')) {
        return AppRoutes.hostEarningsHistory;
      }

      if (resolvedEntity == 'booking' || upperEvent.contains('BOOKING')) {
        final bool isHostEvent = isHostContext ||
            upperEvent.startsWith('HOST_') ||
            upperEvent.contains('REQUEST_RECEIVED');
        if (targetId.isNotEmpty) {
          return isHostEvent
              ? AppRoutes.hostReservationDetailPath(targetId)
              : AppRoutes.reservationStatusPath(targetId);
        }
        return isHostEvent ? AppRoutes.hostDashboard : AppRoutes.bookings;
      }

      if (resolvedEntity == 'property' && targetId.isNotEmpty) {
        return AppRoutes.hostPropertyDetailPath(targetId);
      }

      if (upperEvent.contains('KYC') || upperEvent.contains('APPLICATION')) {
        return AppRoutes.hostOnboarding;
      }

      return isHostContext ? AppRoutes.hostNotifications : fallback;
    } catch (_) {
      return isHostContext ? AppRoutes.hostNotifications : fallback;
    }
  }

  /// Navigate to resolved destination with auth protection.
  static void navigate({
    required BuildContext context,
    required bool isAuthenticated,
    String? deepLink,
    String? entityType,
    String? entityId,
    String? eventType,
    Map<String, dynamic>? data,
    bool isHostContext = false,
  }) {
    final String fallback =
        isHostContext ? AppRoutes.hostNotifications : AppRoutes.notificationsTab;
    final String destination = resolveDestination(
      deepLink: deepLink,
      entityType: entityType,
      entityId: entityId,
      eventType: eventType,
      data: data,
      isHostContext: isHostContext,
      fallback: fallback,
    );

    if (!isAuthenticated) {
      _pendingDestination = destination;
      debugPrint(
        '[IleRouter] Preserved pending notification route: $destination (redirecting to login)',
      );
      context.go(
        '${AppRoutes.login}?returnTo=${Uri.encodeComponent(destination)}',
      );
      return;
    }

    debugPrint('[IleRouter] Navigating to notification route: $destination');
    try {
      context.go(destination);
    } catch (err) {
      debugPrint('[IleRouter] navigation failed ($err); falling back');
      context.go(AppRoutes.notificationsTab);
    }
  }

  /// Resume any preserved notification destination after successful authentication.
  static bool resumePendingIfAny(BuildContext context) {
    if (_pendingDestination != null && _pendingDestination!.isNotEmpty) {
      final String dest = _pendingDestination!;
      _pendingDestination = null;
      debugPrint('[IleRouter] Resuming pending notification route: $dest');
      try {
        context.go(dest);
      } catch (_) {
        context.go(AppRoutes.notificationsTab);
      }
      return true;
    }
    return false;
  }

  static String? _mapDeepLink(
    String deepLink, {
    String fallback = AppRoutes.notificationsTab,
  }) {
    final String trimmed = deepLink.trim();
    if (trimmed.isEmpty) return null;

    String pathWithQuery = trimmed;
    if (trimmed.contains('://')) {
      final Uri? absolute = Uri.tryParse(trimmed);
      if (absolute == null) return null;
      pathWithQuery = absolute.hasQuery
          ? '${absolute.path}?${absolute.query}'
          : absolute.path;
    }

    final Uri? uri = Uri.tryParse(
      pathWithQuery.startsWith('/') ? pathWithQuery : '/$pathWithQuery',
    );
    if (uri == null) return null;
    final String path = uri.path.replaceAll(RegExp(r'/+$'), '').isEmpty
        ? '/'
        : uri.path.replaceAll(RegExp(r'/+$'), '');
    final String query = uri.hasQuery ? '?${uri.query}' : '';

    if (path.contains('/host/reservations/') ||
        path.contains('/host/bookings/')) {
      final String id = path.split('/').last;
      if (id.isNotEmpty) return AppRoutes.hostReservationDetailPath(id);
    }
    if (path.contains('/bookings/status/')) {
      final String id = path.split('/').last;
      if (id.isNotEmpty) {
        final String? token =
            uri.queryParameters['token'] ?? uri.queryParameters['accessToken'];
        return AppRoutes.reservationStatusPath(id, accessToken: token);
      }
    }
    if (path.startsWith('/booking/status/')) {
      // Web email legacy → guest trips list (ref preserved in query when present)
      final String ref =
          uri.queryParameters['ref'] ?? path.split('/').last;
      if (ref.isNotEmpty) {
        return '${AppRoutes.bookings}?ref=${Uri.encodeComponent(ref)}';
      }
      return AppRoutes.bookings;
    }
    if (path.contains('/host/properties/')) {
      final String id = path.split('/').last;
      if (id.isNotEmpty && id != 'new') {
        return AppRoutes.hostPropertyDetailPath(id);
      }
      if (id == 'new') return AppRoutes.hostPropertyCreate;
    }
    if (path.startsWith('/properties/') || path.startsWith('/stay/')) {
      final String slugOrId = path.split('/').last;
      if (slugOrId.isNotEmpty) {
        return AppRoutes.propertyDetailsPath(slugOrId);
      }
      return AppRoutes.explore;
    }
    if (path.contains('/host/onboarding') ||
        path.contains('/host/kyc') ||
        path == '/become-a-host') {
      return AppRoutes.hostOnboarding;
    }
    if (path == '/host' ||
        path == '/host/dashboard' ||
        path == '/host/listings' ||
        path == '/host/bookings') {
      return AppRoutes.hostDashboard;
    }
    if (path == '/trips' || path == '/bookings') {
      final String? bookingId = uri.queryParameters['bookingId'] ??
          uri.queryParameters['booking_id'] ??
          uri.queryParameters['id'];
      if (bookingId != null && bookingId.isNotEmpty) {
        return AppRoutes.reservationStatusPath(bookingId);
      }
      return '${AppRoutes.bookings}$query';
    }
    if (path == '/notifications' ||
        path == '/profile/notifications' ||
        path == '/inbox') {
      return AppRoutes.notificationsTab;
    }
    if (path == '/search' || path.startsWith('/search/')) {
      if (path == '/search' || path == '/search/results') {
        return AppRoutes.searchResults;
      }
      return AppRoutes.destinationSearch;
    }
    if (path == '/login' || path == '/auth/login') {
      return AppRoutes.login;
    }
    if (path == '/signup' || path == '/register' || path == '/auth/register') {
      return AppRoutes.register;
    }
    if (_isKnownMobilePath(path)) {
      return '$path$query';
    }
    return fallback;
  }

  static bool _isKnownMobilePath(String path) {
    const List<String> exact = <String>[
      AppRoutes.explore,
      AppRoutes.wishlist,
      AppRoutes.bookings,
      AppRoutes.inbox,
      AppRoutes.profile,
      AppRoutes.editProfile,
      AppRoutes.notifications,
      AppRoutes.notificationPreferences,
      AppRoutes.help,
      AppRoutes.terms,
      AppRoutes.privacy,
      AppRoutes.hostPolicy,
      AppRoutes.guestPolicy,
      AppRoutes.refundPolicy,
      AppRoutes.hostDashboard,
      AppRoutes.hostProfile,
      AppRoutes.hostBank,
      AppRoutes.hostNotifications,
      AppRoutes.hostOnboarding,
      AppRoutes.hostPropertyCreate,
      AppRoutes.hostEarningsHistory,
      AppRoutes.hostWithdraw,
      AppRoutes.welcome,
      AppRoutes.splash,
    ];
    if (exact.contains(path)) return true;
    if (path.startsWith('/property/')) return true;
    if (path.startsWith('/host/')) return true;
    if (path.startsWith('/search/')) return true;
    if (path.startsWith('/auth/')) return true;
    if (path.startsWith('/bookings/status/')) return true;
    if (path.startsWith('/profile/')) return true;
    if (path.startsWith('/legal/')) return true;
    return false;
  }
}
