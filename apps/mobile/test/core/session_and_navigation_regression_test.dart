import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:ile_mobile/app/app_spacing.dart';
import 'package:ile_mobile/core/api/api_client.dart';
import 'package:ile_mobile/core/api/ile_api.dart';
import 'package:ile_mobile/core/api/session_token_store.dart';
import 'package:ile_mobile/core/models/user.dart';
import 'package:ile_mobile/core/services/notification_router.dart';
import 'package:ile_mobile/core/state/notification_inbox_store.dart';
import 'package:ile_mobile/core/state/session_store.dart';
import 'package:ile_mobile/features/shell/marketplace_shell.dart';
import 'package:provider/provider.dart';

class _MemoryTokenStore implements SessionTokenStore {
  _MemoryTokenStore([this._token]);
  String? _token;

  @override
  Future<String?> read() async => _token;

  @override
  Future<void> write(String? token) async => _token = token;
}

void main() {
  group('Session persistence & transient failure resilience', () {
    test('preserves authenticated session on 500, 403, and network errors', () async {
      int meCallCount = 0;
      final MockClient mockHttp = MockClient((http.Request req) async {
        if (req.url.path.endsWith('/api/auth/me')) {
          meCallCount++;
          if (meCallCount == 1) {
            return http.Response(
              jsonEncode(<String, dynamic>{
                'user': <String, dynamic>{
                  'id': 'usr_123',
                  'email': 'guest@example.test',
                  'firstName': 'Amaka',
                  'lastName': 'Okafor',
                  'role': 'guest',
                  'emailVerified': true,
                },
              }),
              200,
            );
          }
          if (meCallCount == 2) {
            return http.Response(
              jsonEncode(<String, dynamic>{'error': 'Server error'}),
              500,
            );
          }
          if (meCallCount == 3) {
            return http.Response(
              jsonEncode(<String, dynamic>{'error': 'Forbidden'}),
              403,
            );
          }
          throw Exception('SocketException: Network unreachable');
        }
        return http.Response('{}', 200);
      });

      final _MemoryTokenStore store = _MemoryTokenStore('valid_token_1');
      final ApiClient client = ApiClient(client: mockHttp, tokenStore: store);
      final IleApi api = IleApi(client);
      final SessionStore session = SessionStore(api);

      // Wait for initial cold-start restore
      await Future<void>.delayed(const Duration(milliseconds: 50));
      expect(session.isAuthenticated, isTrue);
      expect(session.isRestoringSession, isFalse);
      expect(session.currentUser?.id, 'usr_123');

      // 500 error during background refresh must NOT log out or re-enter splash
      final bool after500 = await session.restoreSession();
      expect(after500, isTrue);
      expect(session.isAuthenticated, isTrue);
      expect(session.isRestoringSession, isFalse);
      expect(await store.read(), 'valid_token_1');

      // 403 error must NOT log out
      final bool after403 = await session.restoreSession();
      expect(after403, isTrue);
      expect(session.isAuthenticated, isTrue);

      // Network failure must NOT log out
      final bool afterNetwork = await session.restoreSession();
      expect(afterNetwork, isTrue);
      expect(session.isAuthenticated, isTrue);
      expect(session.currentUser?.id, 'usr_123');
    });

    test('single-flight 401 refresh retries once and keeps session alive', () async {
      int meCalls = 0;
      int refreshCalls = 0;
      final MockClient mockHttp = MockClient((http.Request req) async {
        if (req.url.path.endsWith('/api/auth/session/refresh')) {
          refreshCalls++;
          return http.Response(
            jsonEncode(<String, dynamic>{'success': true, 'token': 'fresh_token_2'}),
            200,
          );
        }
        if (req.url.path.endsWith('/api/auth/me')) {
          meCalls++;
          if (req.headers['Authorization'] == 'Bearer fresh_token_2') {
            return http.Response(
              jsonEncode(<String, dynamic>{
                'user': <String, dynamic>{
                  'id': 'usr_host_1',
                  'email': 'host@example.test',
                  'firstName': 'Tunde',
                  'lastName': 'Adeyemi',
                  'role': 'host',
                  'emailVerified': true,
                },
              }),
              200,
            );
          }
          return http.Response(jsonEncode(<String, dynamic>{'error': 'Expired'}), 401);
        }
        return http.Response('{}', 200);
      });

      final _MemoryTokenStore store = _MemoryTokenStore('stale_token_1');
      final ApiClient client = ApiClient(client: mockHttp, tokenStore: store);
      final IleApi api = IleApi(client);

      final Map<String, dynamic>? user = await api.getCurrentUser();
      expect(user?['id'], 'usr_host_1');
      expect(refreshCalls, 1);
      expect(meCalls, 2);
      expect(await store.read(), 'fresh_token_2');
    });
  });

  group('Bottom navigation placement regression', () {
    for (final Size size in const <Size>[
      Size(360, 640),
      Size(390, 844),
      Size(412, 915),
    ]) {
      testWidgets(
        'MarketplaceShell bottom dock stays anchored at bottom on ${size.width.toInt()}x${size.height.toInt()}',
        (WidgetTester tester) async {
          tester.view.physicalSize = size;
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          final ApiClient client = ApiClient(
            client: MockClient((_) async => http.Response('{}', 200)),
            tokenStore: _MemoryTokenStore(),
          );
          final IleApi api = IleApi(client);
          final NotificationInboxStore inbox = NotificationInboxStore(api);

          final GoRouter router = GoRouter(
            initialLocation: '/a',
            routes: <RouteBase>[
              StatefulShellRoute.indexedStack(
                builder: (
                  BuildContext context,
                  GoRouterState state,
                  StatefulNavigationShell shell,
                ) {
                  return MarketplaceShell(navigationShell: shell);
                },
                branches: <StatefulShellBranch>[
                  StatefulShellBranch(
                    routes: <RouteBase>[
                      GoRoute(
                        path: '/a',
                        builder: (_, _) => const Center(child: Text('Tab A')),
                      ),
                    ],
                  ),
                  StatefulShellBranch(
                    routes: <RouteBase>[
                      GoRoute(
                        path: '/b',
                        builder: (_, _) => const Center(child: Text('Tab B')),
                      ),
                    ],
                  ),
                  StatefulShellBranch(
                    routes: <RouteBase>[
                      GoRoute(
                        path: '/c',
                        builder: (_, _) => const Center(child: Text('Tab C')),
                      ),
                    ],
                  ),
                  StatefulShellBranch(
                    routes: <RouteBase>[
                      GoRoute(
                        path: '/d',
                        builder: (_, _) => const Center(child: Text('Tab D')),
                      ),
                    ],
                  ),
                  StatefulShellBranch(
                    routes: <RouteBase>[
                      GoRoute(
                        path: '/e',
                        builder: (_, _) => const Center(child: Text('Tab E')),
                      ),
                    ],
                  ),
                ],
              ),
            ],
          );

          await tester.pumpWidget(
            ChangeNotifierProvider<NotificationInboxStore>.value(
              value: inbox,
              child: MaterialApp.router(routerConfig: router),
            ),
          );
          await tester.pump();

          final Finder exploreLabel = find.text('Explore');
          expect(exploreLabel, findsOneWidget);
          final Offset labelPos = tester.getCenter(exploreLabel);
          // Dock MUST be near the bottom of the viewport, NEVER in the middle!
          expect(
            labelPos.dy,
            greaterThan(size.height - AppSpacing.dockHeight - AppSpacing.dockMarginBottom - 20),
          );
          expect(labelPos.dy, lessThan(size.height));

          // Verify tab tap navigation works without crashing or blanking
          await tester.tap(find.text('Profile'));
          await tester.pumpAndSettle();
          expect(find.text('Tab E'), findsOneWidget);
        },
      );
    }
  });

  group('Logout push revocation ordering & notification deep link mapping', () {
    test('onBeforeLogout runs while bearer token is still present in store', () async {
      final MockClient mockHttp = MockClient((http.Request req) async {
        if (req.url.path.endsWith('/api/auth/me')) {
          return http.Response(
            jsonEncode(<String, dynamic>{
              'user': <String, dynamic>{
                'id': 'usr_rev',
                'email': 'rev@example.test',
                'role': 'guest',
                'emailVerified': true,
              },
            }),
            200,
          );
        }
        return http.Response('{}', 200);
      });

      final _MemoryTokenStore store = _MemoryTokenStore('active_token_before_logout');
      final ApiClient client = ApiClient(client: mockHttp, tokenStore: store);
      final IleApi api = IleApi(client);
      final SessionStore session = SessionStore(api);
      await Future<void>.delayed(const Duration(milliseconds: 40));

      String? tokenSeenDuringBeforeLogout;
      session.onBeforeLogout = () async {
        tokenSeenDuringBeforeLogout = await store.read();
      };

      await session.logout();
      expect(tokenSeenDuringBeforeLogout, 'active_token_before_logout');
      expect(await store.read(), isNull);
      expect(session.isAuthenticated, isFalse);
    });

    test('NotificationRouter resolves web and host/guest booking deep links accurately', () {
      expect(
        NotificationRouter.resolveDestination(deepLink: '/trips?bookingId=bk_99'),
        '/bookings/status/bk_99',
      );
      expect(
        NotificationRouter.resolveDestination(deepLink: '/host/reservations/bk_88'),
        '/host/reservations/bk_88',
      );
      expect(
        NotificationRouter.resolveDestination(deepLink: 'https://ilestays.ng/notifications'),
        '/inbox',
      );
      expect(
        NotificationRouter.resolveDestination(
          eventType: 'PAYOUT_DISBURSED',
          isHostContext: true,
        ),
        '/host/earnings/history',
      );
      expect(
        NotificationRouter.resolveDestination(
          entityType: 'booking',
          entityId: 'bk_55',
          eventType: 'BOOKING_CONFIRMED',
          isHostContext: true,
        ),
        '/host/reservations/bk_55',
      );
      expect(
        UserProfile.fromJson(<String, dynamic>{
          'verificationStatus': 'UNDER_REVIEW',
        }).isInReview,
        isTrue,
      );
    });
  });
}
