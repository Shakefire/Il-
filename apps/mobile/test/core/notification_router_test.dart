import 'package:flutter_test/flutter_test.dart';
import 'package:ile_mobile/core/constants/app_routes.dart';
import 'package:ile_mobile/core/services/notification_router.dart';

void main() {
  group('NotificationRouter.resolveDestination', () {
    test('maps web /trips and legacy booking status to mobile bookings', () {
      expect(
        NotificationRouter.resolveDestination(deepLink: '/trips'),
        AppRoutes.bookings,
      );
      expect(
        NotificationRouter.resolveDestination(deepLink: '/trips?ref=ABC'),
        '${AppRoutes.bookings}?ref=ABC',
      );
      expect(
        NotificationRouter.resolveDestination(
          deepLink: '/trips?bookingId=bk_99',
        ),
        AppRoutes.reservationStatusPath('bk_99'),
      );
      expect(
        NotificationRouter.resolveDestination(
          deepLink: '/booking/status/REF1',
        ),
        '${AppRoutes.bookings}?ref=REF1',
      );
    });

    test('maps host aliases and reservations', () {
      expect(
        NotificationRouter.resolveDestination(deepLink: '/host/dashboard'),
        AppRoutes.hostDashboard,
      );
      expect(
        NotificationRouter.resolveDestination(deepLink: '/host/listings'),
        AppRoutes.hostDashboard,
      );
      expect(
        NotificationRouter.resolveDestination(
          deepLink: '/host/reservations/bk_123',
        ),
        AppRoutes.hostReservationDetailPath('bk_123'),
      );
      expect(
        NotificationRouter.resolveDestination(deepLink: '/host/onboarding'),
        AppRoutes.hostOnboarding,
      );
    });

    test('falls back safely for unknown or external links', () {
      expect(
        NotificationRouter.resolveDestination(deepLink: '/does-not-exist'),
        AppRoutes.notificationsTab,
      );
      expect(
        NotificationRouter.resolveDestination(
          deepLink: 'https://evil.example/phish',
        ),
        AppRoutes.notificationsTab,
      );
    });

    test('preserves pending destination for auth resume', () {
      NotificationRouter.clearPendingDestination();
      NotificationRouter.preservePendingDestination('/bookings');
      expect(NotificationRouter.pendingDestination, '/bookings');
      NotificationRouter.clearPendingDestination();
      expect(NotificationRouter.pendingDestination, isNull);
    });
  });
}
