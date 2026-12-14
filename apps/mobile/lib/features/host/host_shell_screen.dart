import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_shadows.dart';
import '../../app/app_spacing.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/constants/app_routes.dart';
import '../../core/state/session_store.dart';
import '../../core/utils/user_role.dart';
import '../../shared/widgets/editorial_chrome.dart';
import '../../shared/widgets/ile_empty_state.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import 'host_calendar_screen.dart';
import 'host_earnings_screen.dart';
import 'host_nav.dart';
import 'host_overview_screen.dart';
import 'host_properties_screen.dart';
import 'host_reservations_screen.dart';

export 'host_nav.dart';

// ---------------------------------------------------------------------------
// Host Shell — real Fastify APIs, unified warm editorial glass dock
// ---------------------------------------------------------------------------

class HostShellScreen extends StatefulWidget {
  const HostShellScreen({super.key});

  /// Authoritative tab index notifier for programmatic tab switching.
  static ValueNotifier<int> get activeTab => HostNavController.instance.activeTab;

  /// Switch the host shell tab from anywhere.
  static void switchTo(int index) => HostNavController.instance.switchTo(index);

  @override
  State<HostShellScreen> createState() => _HostShellScreenState();
}

class _HostShellScreenState extends State<HostShellScreen> {
  int _index = 0;
  bool _loading = true;
  bool _isHost = false;
  String? _error;

  static const List<_HostDockItem> _items = <_HostDockItem>[
    _HostDockItem(
      label: 'Home',
      icon: Icons.home_outlined,
      activeIcon: Icons.home_rounded,
    ),
    _HostDockItem(
      label: 'Stays',
      icon: Icons.apartment_outlined,
      activeIcon: Icons.apartment_rounded,
    ),
    _HostDockItem(
      label: 'Bookings',
      icon: Icons.event_note_outlined,
      activeIcon: Icons.event_note_rounded,
    ),
    _HostDockItem(
      label: 'Calendar',
      icon: Icons.calendar_month_outlined,
      activeIcon: Icons.calendar_month_rounded,
    ),
    _HostDockItem(
      label: 'Earnings',
      icon: Icons.payments_outlined,
      activeIcon: Icons.payments_rounded,
    ),
  ];

  @override
  void initState() {
    super.initState();
    _index = HostNavController.instance.activeTab.value;
    HostNavController.instance.activeTab.addListener(_onActiveTabChanged);
    _gate();
  }

  @override
  void dispose() {
    HostNavController.instance.activeTab.removeListener(_onActiveTabChanged);
    super.dispose();
  }

  void _onActiveTabChanged() {
    if (mounted && _index != HostNavController.instance.activeTab.value) {
      setState(() => _index = HostNavController.instance.activeTab.value);
    }
  }

  Future<void> _gate() async {
    final SessionStore? session = context.read<SessionStore?>();
    if (session != null && (session.isHost || session.isAdmin)) {
      if (mounted) {
        setState(() {
          _isHost = true;
          _loading = false;
          _error = null;
        });
      }
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final IleApi api = context.read<IleApi>();
      final Map<String, dynamic>? user = await api.getCurrentUser();
      final bool allowed = UserRole.canAccessHostWallet(user?['role']);
      if (!mounted) return;
      setState(() {
        _isHost = allowed;
        _loading = false;
      });
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.message;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'We couldn\'t open your host workspace right now. Please try again.';
        _loading = false;
      });
    }
  }

  void _switchTab(int index) {
    if (_index == index) return;
    HapticFeedback.selectionClick();
    HostNavController.instance.switchTo(index);
    setState(() => _index = index);
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Scaffold(
        backgroundColor: EditorialColors.background,
        body: Center(child: IleLoadingIndicator()),
      );
    }
    if (_error != null) {
      return Scaffold(
        backgroundColor: EditorialColors.background,
        body: SafeArea(
          child: Column(
            children: <Widget>[
              TopNavBar(
                title: 'Hosting',
                onBack: () => context.go(AppRoutes.explore),
              ),
              Expanded(
                child: IleErrorState(
                  title: 'Could not open host tools',
                  message: _error!,
                  onRetry: _gate,
                ),
              ),
            ],
          ),
        ),
      );
    }
    if (!_isHost) {
      final SessionStore? session = context.watch<SessionStore?>();
      final bool isInReview = session?.hostProfile?.isInReview == true;
      return Scaffold(
        backgroundColor: EditorialColors.background,
        body: SafeArea(
          child: Column(
            children: <Widget>[
              TopNavBar(
                title: 'Hosting with Ilé',
                onBack: () => context.go(AppRoutes.explore),
              ),
              Expanded(
                child: IleEmptyState(
                  title: isInReview
                      ? 'Application under review'
                      : 'Start hosting with Ilé',
                  message: isInReview
                      ? 'Our team is reviewing your host details. You can check your application progress anytime.'
                      : 'Complete a quick host setup to list your property, manage bookings and receive payouts.',
                  icon: isInReview
                      ? Icons.hourglass_top_rounded
                      : Icons.home_work_outlined,
                  actionLabel: isInReview
                      ? 'Check application status'
                      : 'List your property',
                  onAction: () async {
                    await context.push(AppRoutes.hostOnboarding);
                    if (mounted) {
                      await _gate();
                    }
                  },
                ),
              ),
            ],
          ),
        ),
      );
    }

    final List<Widget> pages = <Widget>[
      const HostOverviewScreen(),
      const HostPropertiesScreen(),
      const HostReservationsScreen(),
      const HostCalendarScreen(),
      const HostEarningsScreen(embedded: true),
    ];

    final double bottomInset = MediaQuery.paddingOf(context).bottom;

    return HostShellScope(
      switchTab: _switchTab,
      child: Scaffold(
        backgroundColor: EditorialColors.background,
        extendBody: true,
        body: Stack(
          children: <Widget>[
            IndexedStack(index: _index, children: pages),
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              height: EditorialLayout.dockClearance(context) + 12,
              child: IgnorePointer(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: <Color>[
                        EditorialColors.background.withValues(alpha: 0.0),
                        EditorialColors.background.withValues(alpha: 0.85),
                        EditorialColors.background,
                      ],
                      stops: const <double>[0.0, 0.55, 1.0],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
        bottomNavigationBar: Padding(
          padding: EdgeInsets.fromLTRB(
            AppSpacing.dockMarginH,
            0,
            AppSpacing.dockMarginH,
            AppSpacing.dockMarginBottom + bottomInset,
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(AppSpacing.dockRadius),
            child: BackdropFilter(
              filter: ImageFilter.blur(sigmaX: 20, sigmaY: 20),
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: EditorialColors.dockGlass,
                  borderRadius: BorderRadius.circular(AppSpacing.dockRadius),
                  border: Border.all(color: EditorialColors.glassStroke),
                  boxShadow: AppShadows.dock,
                ),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(
                    minHeight: AppSpacing.dockHeight,
                  ),
                  child: MediaQuery(
                    data: MediaQuery.of(context).copyWith(
                      textScaler: MediaQuery.textScalerOf(context).clamp(
                        minScaleFactor: 0.9,
                        maxScaleFactor: 1.2,
                      ),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: List<Widget>.generate(_items.length, (int i) {
                        final _HostDockItem item = _items[i];
                        final bool active = _index == i;
                        return Expanded(
                          child: _HostDockButton(
                            item: item,
                            active: active,
                            onTap: () => _switchTab(i),
                          ),
                        );
                      }),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _HostDockItem {
  const _HostDockItem({
    required this.label,
    required this.icon,
    required this.activeIcon,
  });

  final String label;
  final IconData icon;
  final IconData activeIcon;
}

class _HostDockButton extends StatelessWidget {
  const _HostDockButton({
    required this.item,
    required this.active,
    required this.onTap,
  });

  final _HostDockItem item;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final Color fg = active ? EditorialColors.brand : EditorialColors.inkMuted;
    return Semantics(
      button: true,
      selected: active,
      label: item.label,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(24),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 2),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: <Widget>[
              Icon(active ? item.activeIcon : item.icon, size: 22, color: fg),
              const SizedBox(height: 3),
              AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                width: active ? 14 : 0,
                height: 3,
                decoration: BoxDecoration(
                  color: active ? EditorialColors.gold : Colors.transparent,
                  borderRadius: BorderRadius.circular(999),
                ),
              ),
              const SizedBox(height: 2),
              Text(
                item.label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                  color: fg,
                  height: 1.1,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
