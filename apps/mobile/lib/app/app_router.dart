import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/constants/app_routes.dart';
import '../core/services/notification_router.dart';
import '../core/state/session_store.dart';
import '../features/auth/app_splash_screen.dart';
import '../features/auth/forgot_password_screen.dart';
import '../features/auth/login_screen.dart';
import '../features/auth/otp_verification_screen.dart';
import '../features/auth/register_screen.dart';
import '../features/auth/reset_password_screen.dart';
import '../features/auth/welcome_screen.dart';
import '../features/bookings/bookings_screen.dart';
import '../features/bookings/reservation_status_screen.dart';
import '../features/design_system/design_system_preview_screen.dart';
import '../features/explore/explore_screen.dart';
import '../features/host/host_bank_screen.dart';
import '../features/host/host_earnings_history_screen.dart';
import '../features/host/host_notifications_screen.dart';
import '../features/host/host_onboarding_screen.dart';
import '../features/host/host_profile_screen.dart';
import '../features/host/host_property_editor_screen.dart';
import '../features/host/host_reservation_detail_screen.dart';
import '../features/host/host_shell_screen.dart';
import '../features/host/host_wallet_screen.dart';
import '../features/host/host_withdraw_confirm_screen.dart';
import '../features/host/host_withdraw_screen.dart';
import '../features/host/host_withdraw_status_screen.dart';
import '../features/profile/edit_profile_screen.dart';
import '../features/profile/help_screen.dart';
import '../features/profile/legal_screen.dart';
import '../features/profile/notification_preferences_screen.dart';
import '../features/profile/notifications_screen.dart';
import '../features/profile/profile_screen.dart';
import '../features/property/property_detail_screen.dart';
import '../features/property/reserve_screen.dart';
import '../features/search/date_guest_picker_screen.dart';
import '../features/search/destination_search_screen.dart';
import '../features/search/map_search_screen.dart';
import '../features/search/search_results_screen.dart';
import '../features/shell/marketplace_shell.dart';
import '../features/wishlist/wishlist_screen.dart';

/// go_router shell for auth + guest marketplace.
final GlobalKey<NavigatorState> rootNavigatorKey =
    GlobalKey<NavigatorState>(debugLabel: 'root');

GoRouter createAppRouter({SessionStore? sessionStore}) {
  return GoRouter(
    navigatorKey: rootNavigatorKey,
    initialLocation: AppRoutes.splash,
    refreshListenable: sessionStore,
    redirect: (BuildContext context, GoRouterState state) {
      if (sessionStore == null) return null;
      final String loc = state.uri.path;

      // During initial cold-start session restoration: stay on splash screen
      if (sessionStore.isRestoringSession) {
        if (loc != AppRoutes.splash) {
          return AppRoutes.splash;
        }
        return null;
      }

      // Completed restoration and currently on splash screen: redirect to destination
      if (loc == AppRoutes.splash) {
        final String? pending = NotificationRouter.pendingDestination;
        if (pending != null && pending.isNotEmpty) {
          NotificationRouter.clearPendingDestination();
          if (sessionStore.isAuthenticated) {
            return pending;
          }
          return '${AppRoutes.login}?returnTo=${Uri.encodeComponent(pending)}';
        }
        if (sessionStore.isAuthenticated) {
          if (sessionStore.isHost) {
            return sessionStore.isOnboardingComplete
                ? AppRoutes.hostDashboard
                : AppRoutes.hostOnboarding;
          }
          return AppRoutes.explore;
        }
        return AppRoutes.welcome;
      }

      final bool isAuthRoute =
          loc == AppRoutes.login ||
          loc == AppRoutes.register ||
          loc == AppRoutes.welcome ||
          loc == AppRoutes.otp;
      final bool isHostRoute = loc.startsWith('/host');
      final bool hasGuestTrackingToken = loc.startsWith('/bookings/status/') &&
          (state.uri.queryParameters['token']?.isNotEmpty == true ||
              state.uri.queryParameters['accessToken']?.isNotEmpty == true);
      // Shell tabs (/bookings, /inbox, /profile) render their own GuestSignInGate
      // cleanly without hijacking tab navigation. Sub-routes stay strictly protected.
      final bool isProtectedSubRoute =
          loc == AppRoutes.editProfile ||
          loc == AppRoutes.notificationPreferences ||
          (loc.startsWith('/bookings/status/') && !hasGuestTrackingToken);

      // Unauthenticated user trying to access protected host or account sub-routes
      if (!sessionStore.isAuthenticated &&
          (isHostRoute || isProtectedSubRoute)) {
        return '${AppRoutes.login}?returnTo=${Uri.encodeComponent(state.uri.toString())}';
      }

      // Authenticated user landing on login, register, welcome, or otp: redirect based on authoritative role
      if (sessionStore.isAuthenticated && isAuthRoute) {
        final String? rawReturn =
            state.uri.queryParameters['returnTo'] ??
                NotificationRouter.pendingDestination;
        NotificationRouter.clearPendingDestination();
        if (rawReturn != null && rawReturn.isNotEmpty) {
          final String pathOnly = Uri.tryParse(rawReturn)?.path ?? rawReturn;
          final bool isAuthDest = pathOnly == AppRoutes.welcome ||
              pathOnly == AppRoutes.splash ||
              pathOnly.startsWith('/auth');
          final bool isHostDest = pathOnly.startsWith('/host');
          final bool allowed = !isAuthDest &&
              (!isHostDest || sessionStore.isHost || sessionStore.isAdmin);
          if (allowed) {
            return rawReturn;
          }
        }
        if (sessionStore.isHost) {
          return sessionStore.isOnboardingComplete
              ? AppRoutes.hostDashboard
              : AppRoutes.hostOnboarding;
        }
        return AppRoutes.explore;
      }

      return null;
    },
    errorBuilder: (BuildContext context, GoRouterState state) {
      return Scaffold(
        body: SafeArea(
          child: Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  const Text(
                    'That link is unavailable',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'The page may have moved. Open notifications or explore stays instead.',
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 20),
                  FilledButton(
                    onPressed: () => context.go(AppRoutes.notificationsTab),
                    child: const Text('Open notifications'),
                  ),
                  TextButton(
                    onPressed: () => context.go(AppRoutes.explore),
                    child: const Text('Explore stays'),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    },
    routes: <RouteBase>[
      GoRoute(
        path: AppRoutes.splash,
        name: 'splash',
        builder: (BuildContext context, GoRouterState state) {
          return const AppSplashScreen();
        },
      ),
      GoRoute(
        path: AppRoutes.welcome,
        name: 'welcome',
        builder: (BuildContext context, GoRouterState state) {
          return const WelcomeScreen();
        },
      ),
      GoRoute(
        path: AppRoutes.login,
        name: 'login',
        builder: (BuildContext context, GoRouterState state) {
          final String? returnTo = state.uri.queryParameters['returnTo'];
          return LoginScreen(returnTo: returnTo);
        },
      ),
      GoRoute(
        path: AppRoutes.register,
        name: 'register',
        builder: (BuildContext context, GoRouterState state) {
          final String? returnTo = state.uri.queryParameters['returnTo'];
          return RegisterScreen(returnTo: returnTo);
        },
      ),
      GoRoute(
        path: AppRoutes.otp,
        name: 'otp',
        builder: (BuildContext context, GoRouterState state) {
          final String email =
              state.uri.queryParameters['email'] ?? 'guest@ile.app';
          final String phone = state.uri.queryParameters['phone'] ??
              AppRoutesDefaults.maskedPhone;
          return OtpVerificationScreen(
            email: email,
            maskedPhone: phone,
          );
        },
      ),
      GoRoute(
        path: AppRoutes.forgotPassword,
        name: 'forgotPassword',
        builder: (BuildContext context, GoRouterState state) {
          return const ForgotPasswordScreen();
        },
      ),
      GoRoute(
        path: AppRoutes.resetPassword,
        name: 'resetPassword',
        builder: (BuildContext context, GoRouterState state) {
          return ResetPasswordScreen(
            token: state.uri.queryParameters['token'],
          );
        },
      ),
      GoRoute(
        path: AppRoutes.designSystem,
        name: 'designSystem',
        builder: (BuildContext context, GoRouterState state) {
          return const DesignSystemPreviewScreen();
        },
      ),
      StatefulShellRoute.indexedStack(
        builder: (
          BuildContext context,
          GoRouterState state,
          StatefulNavigationShell navigationShell,
        ) {
          return MarketplaceShell(navigationShell: navigationShell);
        },
        branches: <StatefulShellBranch>[
          StatefulShellBranch(
            routes: <RouteBase>[
              GoRoute(
                path: AppRoutes.explore,
                name: 'explore',
                builder: (BuildContext context, GoRouterState state) {
                  return const ExploreScreen();
                },
              ),
            ],
          ),
          StatefulShellBranch(
            routes: <RouteBase>[
              GoRoute(
                path: AppRoutes.wishlist,
                name: 'wishlist',
                builder: (BuildContext context, GoRouterState state) {
                  return const WishlistScreen();
                },
              ),
            ],
          ),
          StatefulShellBranch(
            routes: <RouteBase>[
              GoRoute(
                path: AppRoutes.bookings,
                name: 'bookings',
                builder: (BuildContext context, GoRouterState state) {
                  return const BookingsScreen();
                },
              ),
            ],
          ),
          StatefulShellBranch(
            routes: <RouteBase>[
              GoRoute(
                path: AppRoutes.inbox,
                name: 'inbox',
                builder: (BuildContext context, GoRouterState state) {
                  // Messaging removed — shell tab shows in-app notifications.
                  return const NotificationsScreen(embedded: true);
                },
              ),
            ],
          ),
          StatefulShellBranch(
            routes: <RouteBase>[
              GoRoute(
                path: AppRoutes.profile,
                name: 'profile',
                builder: (BuildContext context, GoRouterState state) {
                  return const ProfileScreen();
                },
              ),
            ],
          ),
        ],
      ),
      GoRoute(
        path: AppRoutes.destinationSearch,
        name: 'destinationSearch',
        builder: (BuildContext context, GoRouterState state) {
          return const DestinationSearchScreen();
        },
      ),
      GoRoute(
        path: AppRoutes.dateGuestPicker,
        name: 'dateGuestPicker',
        builder: (BuildContext context, GoRouterState state) {
          final Map<String, String> q = state.uri.queryParameters;
          return DateGuestPickerScreen(
            editMode: q['edit'] == '1',
            maxGuests: int.tryParse(q['maxGuests'] ?? ''),
            minimumNights: int.tryParse(q['minNights'] ?? '') ?? 1,
            propertyId: q['propertyId'],
            nightlyRate: int.tryParse(q['nightlyRate'] ?? ''),
          );
        },
      ),
      GoRoute(
        path: AppRoutes.searchResults,
        name: 'searchResults',
        builder: (BuildContext context, GoRouterState state) {
          return const SearchResultsScreen();
        },
      ),
      GoRoute(
        path: AppRoutes.mapSearch,
        name: 'mapSearch',
        builder: (BuildContext context, GoRouterState state) {
          return const MapSearchScreen();
        },
      ),
      GoRoute(
        path: AppRoutes.propertyDetails,
        name: 'propertyDetails',
        pageBuilder: (BuildContext context, GoRouterState state) {
          final bool reduceMotion = MediaQuery.disableAnimationsOf(context);
          final String slug = state.pathParameters['slug'] ?? '';
          return CustomTransitionPage<void>(
            key: state.pageKey,
            transitionDuration: reduceMotion
                ? Duration.zero
                : const Duration(milliseconds: 380),
            reverseTransitionDuration: reduceMotion
                ? Duration.zero
                : const Duration(milliseconds: 240),
            child: PropertyDetailScreen(
              slug: slug,
              heroScope: state.uri.queryParameters['hero'],
            ),
            transitionsBuilder: (
              BuildContext context,
              Animation<double> animation,
              Animation<double> secondaryAnimation,
              Widget child,
            ) {
              return FadeTransition(
                opacity: CurvedAnimation(
                  parent: animation,
                  curve: Curves.easeOutCubic,
                ),
                child: child,
              );
            },
          );
        },
      ),
      GoRoute(
        path: AppRoutes.reserve,
        name: 'reserve',
        builder: (BuildContext context, GoRouterState state) {
          final String slug = state.pathParameters['slug'] ?? '';
          return ReserveScreen(slug: slug);
        },
      ),
      GoRoute(
        path: AppRoutes.reservationStatus,
        name: 'reservationStatus',
        builder: (BuildContext context, GoRouterState state) {
          final String id = state.pathParameters['id'] ?? '';
          final String? token = state.uri.queryParameters['token'];
          return ReservationStatusScreen(
            bookingId: id,
            accessToken: token,
          );
        },
      ),
      GoRoute(
        path: AppRoutes.editProfile,
        name: 'editProfile',
        builder: (BuildContext context, GoRouterState state) {
          return const EditProfileScreen();
        },
      ),
      GoRoute(
        path: AppRoutes.notifications,
        name: 'notifications',
        builder: (BuildContext context, GoRouterState state) {
          return const NotificationsScreen();
        },
      ),
      GoRoute(
        path: AppRoutes.notificationPreferences,
        name: 'notificationPreferences',
        builder: (BuildContext context, GoRouterState state) {
          return const NotificationPreferencesScreen();
        },
      ),
      GoRoute(
        path: AppRoutes.help,
        name: 'help',
        builder: (BuildContext context, GoRouterState state) {
          return const HelpScreen();
        },
      ),
      GoRoute(
        path: AppRoutes.terms,
        name: 'terms',
        builder: (BuildContext context, GoRouterState state) {
          return const LegalScreen(policyId: 'terms');
        },
      ),
      GoRoute(
        path: AppRoutes.privacy,
        name: 'privacy',
        builder: (BuildContext context, GoRouterState state) {
          return const LegalScreen(policyId: 'privacy');
        },
      ),
      GoRoute(
        path: AppRoutes.hostPolicy,
        name: 'hostPolicy',
        builder: (BuildContext context, GoRouterState state) {
          return const LegalScreen(policyId: 'host-policy');
        },
      ),
      GoRoute(
        path: AppRoutes.guestPolicy,
        name: 'guestPolicy',
        builder: (BuildContext context, GoRouterState state) {
          return const LegalScreen(policyId: 'guest-policy');
        },
      ),
      GoRoute(
        path: AppRoutes.refundPolicy,
        name: 'refundPolicy',
        builder: (BuildContext context, GoRouterState state) {
          return const LegalScreen(policyId: 'refund-policy');
        },
      ),
      GoRoute(
        path: AppRoutes.hostDashboard,
        name: 'hostDashboard',
        builder: (BuildContext context, GoRouterState state) {
          return const HostShellScreen();
        },
        routes: <RouteBase>[
          GoRoute(
            path: 'profile',
            name: 'hostProfile',
            builder: (BuildContext context, GoRouterState state) {
              return const HostProfileScreen();
            },
          ),
          GoRoute(
            path: 'onboarding',
            name: 'hostOnboarding',
            builder: (BuildContext context, GoRouterState state) {
              return const HostOnboardingScreen();
            },
          ),
          GoRoute(
            path: 'bank',
            name: 'hostBank',
            builder: (BuildContext context, GoRouterState state) {
              return const HostBankScreen();
            },
          ),
          GoRoute(
            path: 'notifications',
            name: 'hostNotifications',
            builder: (BuildContext context, GoRouterState state) {
              return const HostNotificationsScreen();
            },
          ),
          GoRoute(
            path: 'wallet',
            name: 'hostWallet',
            builder: (BuildContext context, GoRouterState state) {
              return const HostWalletScreen();
            },
          ),
          GoRoute(
            path: 'earnings/history',
            name: 'hostEarningsHistory',
            builder: (BuildContext context, GoRouterState state) {
              final Map<String, dynamic>? wallet =
                  state.extra is Map<String, dynamic>
                      ? state.extra as Map<String, dynamic>
                      : null;
              return HostEarningsHistoryScreen(initialWallet: wallet);
            },
          ),
          GoRoute(
            path: 'withdraw',
            name: 'hostWithdraw',
            builder: (BuildContext context, GoRouterState state) {
              final Map<String, dynamic>? extra =
                  state.extra is Map<String, dynamic>
                      ? state.extra as Map<String, dynamic>
                      : null;
              return HostWithdrawScreen(
                available: (extra?['available'] as num?)?.toInt() ?? 0,
                bank: extra?['bank'] is Map<String, dynamic>
                    ? extra!['bank'] as Map<String, dynamic>
                    : null,
              );
            },
          ),
          GoRoute(
            path: 'withdraw/confirm',
            name: 'hostWithdrawConfirm',
            redirect: (BuildContext context, GoRouterState state) {
              if (state.extra is! Map<String, dynamic>) {
                return AppRoutes.hostDashboard;
              }
              return null;
            },
            builder: (BuildContext context, GoRouterState state) {
              final Map<String, dynamic> extra =
                  state.extra as Map<String, dynamic>;
              return HostWithdrawConfirmScreen(
                amount: (extra['amount'] as num?)?.toInt() ?? 0,
                bank: extra['bank'] is Map<String, dynamic>
                    ? extra['bank'] as Map<String, dynamic>
                    : <String, dynamic>{},
              );
            },
          ),
          GoRoute(
            path: 'withdraw/status',
            name: 'hostWithdrawStatus',
            redirect: (BuildContext context, GoRouterState state) {
              if (state.extra is! Map<String, dynamic>) {
                return AppRoutes.hostDashboard;
              }
              return null;
            },
            builder: (BuildContext context, GoRouterState state) {
              final Map<String, dynamic> extra =
                  state.extra as Map<String, dynamic>;
              return HostWithdrawStatusScreen(
                result: extra['result'] is Map<String, dynamic>
                    ? extra['result'] as Map<String, dynamic>
                    : <String, dynamic>{},
                amount: (extra['amount'] as num?)?.toInt() ?? 0,
              );
            },
          ),
          GoRoute(
            path: 'reservations/:id',
            name: 'hostReservationDetail',
            builder: (BuildContext context, GoRouterState state) {
              final String id = state.pathParameters['id'] ?? '';
              return HostReservationDetailScreen(bookingId: id);
            },
          ),
          GoRoute(
            path: 'properties/new',
            name: 'hostPropertyCreate',
            builder: (BuildContext context, GoRouterState state) {
              return const HostPropertyEditorScreen();
            },
          ),
          GoRoute(
            path: 'properties/:id',
            name: 'hostPropertyDetail',
            builder: (BuildContext context, GoRouterState state) {
              final String id = state.pathParameters['id'] ?? '';
              return HostPropertyEditorScreen(propertyId: id);
            },
            routes: <RouteBase>[
              GoRoute(
                path: 'edit',
                name: 'hostPropertyEdit',
                builder: (BuildContext context, GoRouterState state) {
                  final String id = state.pathParameters['id'] ?? '';
                  return HostPropertyEditorScreen(propertyId: id);
                },
              ),
            ],
          ),
        ],
      ),
    ],
  );
}
