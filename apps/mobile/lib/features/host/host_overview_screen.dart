import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/constants/app_routes.dart';
import '../../core/host_messages.dart';
import '../../core/utils/formatters.dart';
import '../../core/utils/media_url.dart';
import '../../shared/widgets/skeleton/skeleton_box.dart';
import '../../shared/widgets/editorial_chrome.dart';
import 'host_chrome.dart';
import 'host_nav.dart';
import 'widgets/notification_permission_sheet.dart';

// ---------------------------------------------------------------------------
// Ilé Host — Premium Modern Home Dashboard
// ---------------------------------------------------------------------------

class HostOverviewScreen extends StatefulWidget {
  const HostOverviewScreen({super.key});

  @override
  State<HostOverviewScreen> createState() => _HostOverviewScreenState();
}

class _HostOverviewScreenState extends State<HostOverviewScreen> {
  bool _loading = true;
  String? _error;

  Map<String, dynamic>? _dashboard;
  Map<String, dynamic>? _onboarding;
  Map<String, dynamic>? _wallet;
  List<Map<String, dynamic>> _properties = <Map<String, dynamic>>[];
  List<Map<String, dynamic>> _bookings = <Map<String, dynamic>>[];

  /// Segmented control state for bookings: 0 = Upcoming, 1 = Current stays
  int _bookingSegment = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final IleApi api = context.read<IleApi>();
      final List<dynamic> results = await Future.wait<dynamic>(<Future<dynamic>>[
        api.getHostDashboard(),
        api.getHostOnboardingStatus(),
        api.getHostWallet(),
        api.getHostProperties(),
        api.getHostBookings(),
      ]);
      if (!mounted) return;

      final Map<String, dynamic> walletRes =
          Map<String, dynamic>.from(results[2] as Map);

      setState(() {
        _dashboard = Map<String, dynamic>.from(results[0] as Map);
        _onboarding = Map<String, dynamic>.from(results[1] as Map);
        _wallet = walletRes['wallet'] is Map
            ? Map<String, dynamic>.from(walletRes['wallet'] as Map)
            : walletRes;
        _properties = results[3] as List<Map<String, dynamic>>;
        _bookings = results[4] as List<Map<String, dynamic>>;
        _loading = false;
      });

      if (mounted) {
        NotificationPermissionSheet.showIfFirstTime(context);
      }
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.message;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'We couldn\'t load your host overview right now. Please try again.';
        _loading = false;
      });
    }
  }

  // ── Derived Properties ────────────────────────────────────────────────────

  bool get _kycApproved {
    final String s =
        (_onboarding?['verificationStatus']?.toString() ?? '').toUpperCase();
    return s == 'APPROVED' || _onboarding?['isVerified'] == true;
  }

  String _statusOf(Map<String, dynamic> b) =>
      (b['bookingStatus'] ?? b['status'] ?? '').toString().toUpperCase();

  List<Map<String, dynamic>> get _upcomingBookings {
    final DateTime now = DateTime.now();
    final DateTime today = DateTime(now.year, now.month, now.day);
    return _bookings.where((Map<String, dynamic> b) {
      final String s = _statusOf(b);
      if (s != 'CONFIRMED' && s != 'PENDING_HOST' && s != 'PAYMENT_PENDING') {
        return false;
      }
      final DateTime? co =
          DateTime.tryParse(b['checkOutDate']?.toString() ?? '');
      if (co == null) return false;
      final DateTime coDay = DateTime(co.year, co.month, co.day);
      return !coDay.isBefore(today);
    }).toList()
      ..sort((Map<String, dynamic> a, Map<String, dynamic> b) {
        final DateTime? da =
            DateTime.tryParse(a['checkInDate']?.toString() ?? '');
        final DateTime? db =
            DateTime.tryParse(b['checkInDate']?.toString() ?? '');
        if (da == null) return 1;
        if (db == null) return -1;
        return da.compareTo(db);
      });
  }

  List<Map<String, dynamic>> get _currentStays {
    final DateTime now = DateTime.now();
    final DateTime today = DateTime(now.year, now.month, now.day);
    return _bookings.where((Map<String, dynamic> b) {
      if (_statusOf(b) != 'CONFIRMED') return false;
      final DateTime? ci =
          DateTime.tryParse(b['checkInDate']?.toString() ?? '');
      final DateTime? co =
          DateTime.tryParse(b['checkOutDate']?.toString() ?? '');
      if (ci == null || co == null) return false;
      final DateTime ciDay = DateTime(ci.year, ci.month, ci.day);
      final DateTime coDay = DateTime(co.year, co.month, co.day);
      return !today.isBefore(ciDay) && !today.isAfter(coDay);
    }).toList();
  }

  int get _totalProperties => _properties.length;

  int get _activeProperties => _properties
      .where((Map<String, dynamic> p) =>
          (p['status']?.toString() ?? '').toUpperCase() == 'PUBLISHED')
      .length;

  int get _unavailableProperties => _properties.where((Map<String, dynamic> p) {
        final String s = (p['status']?.toString() ?? '').toUpperCase();
        return s == 'SUSPENDED' || s == 'ARCHIVED' || s == 'UNPUBLISHED';
      }).length;

  double get _occupancyRate {
    final Map<String, dynamic>? occ =
        _dashboard?['occupancy'] as Map<String, dynamic>?;
    final double? rate = (occ?['occupancyRate'] as num?)?.toDouble();
    if (rate != null) return rate > 1.0 ? (rate / 100.0) : rate;
    if (_properties.isEmpty) return 0.0;
    // Calculate simple estimate if backend metric is not populated
    final int confirmedStays = _bookings
        .where((Map<String, dynamic> b) => _statusOf(b) == 'CONFIRMED')
        .length;
    return (confirmedStays / (_properties.length * 3.0)).clamp(0.0, 1.0);
  }

  int get _totalBookingsCount {
    final Map<String, dynamic>? counts =
        _dashboard?['counts'] as Map<String, dynamic>?;
    if (counts != null) {
      final int? v = (counts['total'] as num?)?.toInt() ??
          (counts['confirmedTotal'] as num?)?.toInt();
      if (v != null) return v;
    }
    return _bookings
        .where((Map<String, dynamic> b) =>
            _statusOf(b) == 'CONFIRMED' || _statusOf(b) == 'COMPLETED')
        .length;
  }

  String get _greeting {
    final int h = DateTime.now().hour;
    final String part = h < 12
        ? 'Good morning'
        : (h < 17 ? 'Good afternoon' : 'Good evening');
    final dynamic profile = _onboarding?['profile'];
    final String? rawName = _onboarding?['firstName']?.toString() ??
        (profile is Map ? profile['firstName']?.toString() : null);
    final String name = (rawName == null ||
            rawName.trim().isEmpty ||
            rawName.contains('@'))
        ? ''
        : rawName.trim();
    return name.isEmpty ? part : '$part, $name';
  }

  // ── Build ─────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFFAFAF8),
      appBar: HostChromeAppBar(
        title: 'Ilé Host',
        showBrand: true,
        actions: <Widget>[
          HostChromeActionButton(
            tooltip: 'Add new property',
            onTap: () => context.push(AppRoutes.hostPropertyCreate),
            child: const Icon(
              Icons.add_rounded,
              color: EditorialColors.ink,
              size: 20,
            ),
          ),
        ],
      ),
      body: _loading
          ? const _DashboardSkeleton()
          : _error != null
              ? _ErrorView(message: _error!, onRetry: _load)
              : RefreshIndicator(
                  color: EditorialColors.brand,
                  onRefresh: _load,
                  child: ListView(
                    padding: EdgeInsets.fromLTRB(
                      AppSpacing.screenHorizontal,
                      20,
                      AppSpacing.screenHorizontal,
                      EditorialLayout.dockClearance(context) + 24,
                    ),
                    children: <Widget>[
                      // ── 1. Greeting & Verified Indicator ──────────────────
                      _WelcomeHeader(
                        greeting: _greeting,
                        onboarding: _onboarding,
                        kycApproved: _kycApproved,
                        onContinueKyc: () =>
                            context.push(AppRoutes.hostOnboarding),
                      ),

                      const SizedBox(height: 24),

                      // ── 2. Your Properties ────────────────────────────────
                      _SectionHeaderRow(
                        title: 'YOUR PROPERTIES',
                        onSeeAll: () =>
                            HostNavController.to(HostTab.properties),
                      ),
                      const SizedBox(height: 10),
                      _PropertyMetricsCard(
                        total: _totalProperties,
                        active: _activeProperties,
                        unavailable: _unavailableProperties,
                      ),

                      const SizedBox(height: 28),

                      // ── 3. Bookings & Reservations ────────────────────────
                      _SectionHeaderRow(
                        title: 'BOOKINGS',
                        onSeeAll: () =>
                            HostNavController.to(HostTab.reservations),
                      ),
                      const SizedBox(height: 12),
                      _BookingsSegmentedSection(
                        selectedSegment: _bookingSegment,
                        onSegmentChanged: (int idx) =>
                            setState(() => _bookingSegment = idx),
                        upcoming: _upcomingBookings,
                        current: _currentStays,
                        onViewBooking: (String id) {
                          if (id.isNotEmpty) {
                            context
                                .push(AppRoutes.hostReservationDetailPath(id));
                          } else {
                            HostNavController.to(HostTab.reservations);
                          }
                        },
                      ),

                      const SizedBox(height: 28),

                      // ── 4. Performance Mini-Widgets ───────────────────────
                      const _SectionHeaderLabel(title: 'PERFORMANCE'),
                      const SizedBox(height: 10),
                      _PerformanceMiniWidgets(
                        occupancyRate: _occupancyRate,
                        totalBookings: _totalBookingsCount,
                      ),

                      const SizedBox(height: 28),

                      // ── 5. Financial Overview Mini-Widget ─────────────────
                      _SectionHeaderRow(
                        title: 'FINANCIAL OVERVIEW',
                        seeAllLabel: 'View wallet',
                        onSeeAll: () =>
                            HostNavController.to(HostTab.earnings),
                      ),
                      const SizedBox(height: 10),
                      _FinancialOverviewCard(
                        wallet: _wallet,
                        onTap: () =>
                            HostNavController.to(HostTab.earnings),
                      ),
                    ],
                  ),
                ),
    );
  }
}

// ============================================================================
// 1. Header & Welcome Components
// ============================================================================

class _WelcomeHeader extends StatelessWidget {
  const _WelcomeHeader({
    required this.greeting,
    required this.onboarding,
    required this.kycApproved,
    required this.onContinueKyc,
  });

  final String greeting;
  final Map<String, dynamic>? onboarding;
  final bool kycApproved;
  final VoidCallback onContinueKyc;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: <Widget>[
            Expanded(
              child: Text(
                greeting,
                style: const TextStyle(
                  fontSize: 26,
                  fontWeight: FontWeight.w700,
                  color: Color(0xFF141917),
                  letterSpacing: -0.4,
                ),
              ),
            ),
            if (!kycApproved) ...<Widget>[
              const SizedBox(width: 8),
              Flexible(
                child: _CompactKycWarning(
                  status: onboarding?['verificationStatus']?.toString() ?? '',
                  onTap: onContinueKyc,
                ),
              ),
            ],
          ],
        ),
        const SizedBox(height: 4),
        const Text(
          "Here's your hosting overview.",
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w400,
            color: Color(0xFF6B7280),
          ),
        ),
      ],
    );
  }
}

class _CompactKycWarning extends StatelessWidget {
  const _CompactKycWarning({required this.status, required this.onTap});

  final String status;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final bool rejected = status.toUpperCase() == 'REJECTED' ||
        status.toUpperCase() == 'NEEDS_MORE_INFO';
    final Color bg = rejected ? const Color(0xFFFEF2F2) : const Color(0xFFFFFBEB);
    final Color border =
        rejected ? const Color(0xFFFECACA) : const Color(0xFFFDE68A);
    final Color fg = rejected ? const Color(0xFF991B1B) : const Color(0xFF92400E);
    final IconData icon = rejected
        ? Icons.error_outline_rounded
        : Icons.info_outline_rounded;

    return MouseRegion(
      cursor: SystemMouseCursors.click,
      child: Material(
        color: bg,
        borderRadius: BorderRadius.circular(16),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(16),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: border),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Icon(icon, size: 12, color: fg),
                const SizedBox(width: 4),
                Text(
                  HostMessages.verificationLabel(status),
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: fg,
                  ),
                ),
                const SizedBox(width: 2),
                Icon(Icons.chevron_right_rounded, size: 12, color: fg),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ============================================================================
// Section Header Utilities
// ============================================================================

class _SectionHeaderLabel extends StatelessWidget {
  const _SectionHeaderLabel({required this.title});
  final String title;

  @override
  Widget build(BuildContext context) {
    return Text(
      title,
      style: const TextStyle(
        fontSize: 12,
        letterSpacing: 0.8,
        fontWeight: FontWeight.w700,
        color: Color(0xFF6B7280),
      ),
    );
  }
}

class _SectionHeaderRow extends StatelessWidget {
  const _SectionHeaderRow({
    required this.title,
    required this.onSeeAll,
    this.seeAllLabel = 'See all',
  });

  final String title;
  final VoidCallback onSeeAll;
  final String seeAllLabel;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: <Widget>[
        Expanded(child: _SectionHeaderLabel(title: title)),
        MouseRegion(
          cursor: SystemMouseCursors.click,
          child: InkWell(
            onTap: onSeeAll,
            borderRadius: BorderRadius.circular(8),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Text(
                    seeAllLabel,
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF063B29),
                    ),
                  ),
                  const SizedBox(width: 3),
                  const Icon(
                    Icons.arrow_forward_rounded,
                    size: 14,
                    color: Color(0xFF063B29),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

// ============================================================================
// 2. Metric Cards (Your Properties)
// ============================================================================

class _PropertyMetricsCard extends StatelessWidget {
  const _PropertyMetricsCard({
    required this.total,
    required this.active,
    required this.unavailable,
  });

  final int total;
  final int active;
  final int unavailable;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE5E7EB)),
        boxShadow: const <BoxShadow>[
          BoxShadow(
            color: Color(0x06000000),
            blurRadius: 10,
            offset: Offset(0, 2),
          ),
        ],
      ),
      child: total == 0
          ? Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: <Widget>[
                  const Expanded(
                    child: Text(
                      'No properties listed yet. Create your first property to start hosting.',
                      style: TextStyle(
                        fontSize: 13,
                        color: Color(0xFF6B7280),
                      ),
                    ),
                  ),
                  TextButton.icon(
                    onPressed: () => context.push(AppRoutes.hostPropertyCreate),
                    icon: const Icon(Icons.add_rounded, size: 16),
                    label: const Text('Add'),
                    style: TextButton.styleFrom(
                      foregroundColor: const Color(0xFF063B29),
                    ),
                  ),
                ],
              ),
            )
          : Row(
              children: <Widget>[
                // 1. Total Column
                Expanded(
                  child: _MetricTapCell(
                    value: '$total',
                    label: 'TOTAL',
                    isHighlighted: false,
                    onTap: () => HostNavController.to(
                      HostTab.properties,
                      clearPropertyFilter: true,
                    ),
                  ),
                ),
                Container(
                  width: 1,
                  height: 48,
                  color: const Color(0xFFE5E7EB),
                ),
                // 2. Active Column (Highlighted Accent)
                Expanded(
                  child: _MetricTapCell(
                    value: '$active',
                    label: 'ACTIVE',
                    isHighlighted: true,
                    onTap: () =>
                        HostNavController.to(HostTab.properties, propertyFilter: 'ACTIVE'),
                  ),
                ),
                Container(
                  width: 1,
                  height: 48,
                  color: const Color(0xFFE5E7EB),
                ),
                // 3. Unavailable Column
                Expanded(
                  child: _MetricTapCell(
                    value: '$unavailable',
                    label: 'UNAVAILABLE',
                    isHighlighted: false,
                    isMuted: true,
                    onTap: () =>
                        HostNavController.to(HostTab.properties, propertyFilter: 'UNAVAILABLE'),
                  ),
                ),
              ],
            ),
    );
  }
}

class _MetricTapCell extends StatelessWidget {
  const _MetricTapCell({
    required this.value,
    required this.label,
    required this.isHighlighted,
    this.isMuted = false,
    required this.onTap,
  });

  final String value;
  final String label;
  final bool isHighlighted;
  final bool isMuted;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 8),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              if (isHighlighted)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF0FDF4),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: const Color(0xFFDCFCE7)),
                  ),
                  child: Text(
                    value,
                    style: const TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFF063B29),
                    ),
                  ),
                )
              else
                Text(
                  value,
                  style: TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.w700,
                    color: isMuted ? const Color(0xFF6B7280) : const Color(0xFF141917),
                  ),
                ),
              const SizedBox(height: 4),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  if (isHighlighted) ...<Widget>[
                    Container(
                      width: 6,
                      height: 6,
                      decoration: const BoxDecoration(
                        color: Color(0xFF063B29),
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 4),
                  ],
                  Flexible(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12,
                        letterSpacing: 0.4,
                        fontWeight: isHighlighted ? FontWeight.w700 : FontWeight.w600,
                        color: isHighlighted
                            ? const Color(0xFF063B29)
                            : const Color(0xFF6B7280),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ============================================================================
// 3. Bookings & Reservations Segmented Control and Stay Cards
// ============================================================================

class _BookingsSegmentedSection extends StatelessWidget {
  const _BookingsSegmentedSection({
    required this.selectedSegment,
    required this.onSegmentChanged,
    required this.upcoming,
    required this.current,
    required this.onViewBooking,
  });

  final int selectedSegment;
  final ValueChanged<int> onSegmentChanged;
  final List<Map<String, dynamic>> upcoming;
  final List<Map<String, dynamic>> current;
  final void Function(String id) onViewBooking;

  @override
  Widget build(BuildContext context) {
    final List<Map<String, dynamic>> activeList =
        selectedSegment == 0 ? upcoming : current;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        // Sliding Segmented Pill Switcher
        Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(
            color: const Color(0xFFEFECE6),
            borderRadius: BorderRadius.circular(24),
          ),
          child: Row(
            children: <Widget>[
              Expanded(
                child: _PillSegment(
                  label: 'Upcoming (${upcoming.length})',
                  isSelected: selectedSegment == 0,
                  onTap: () => onSegmentChanged(0),
                ),
              ),
              Expanded(
                child: _PillSegment(
                  label: 'Current stays (${current.length})',
                  isSelected: selectedSegment == 1,
                  onTap: () => onSegmentChanged(1),
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 12),

        // Stay Card or Empty State
        if (activeList.isEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(vertical: 24, horizontal: 16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFFE5E7EB)),
            ),
            child: Center(
              child: Text(
                selectedSegment == 0
                    ? 'No upcoming stays scheduled.'
                    : 'No guests currently staying.',
                style: const TextStyle(
                  fontSize: 13,
                  color: Color(0xFF6B7280),
                ),
              ),
            ),
          )
        else
          ...activeList.take(2).map((Map<String, dynamic> b) => Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: _RedesignedStayCard(
                  booking: b,
                  isCurrentStay: selectedSegment == 1,
                  onTap: () => onViewBooking(b['id']?.toString() ?? ''),
                ),
              )),
      ],
    );
  }
}

class _PillSegment extends StatelessWidget {
  const _PillSegment({
    required this.label,
    required this.isSelected,
    required this.onTap,
  });

  final String label;
  final bool isSelected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        curve: Curves.easeInOut,
        padding: const EdgeInsets.symmetric(vertical: 8),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: isSelected ? Colors.white : Colors.transparent,
          borderRadius: BorderRadius.circular(20),
          boxShadow: isSelected
              ? const <BoxShadow>[
                  BoxShadow(
                    color: Color(0x0F000000),
                    blurRadius: 4,
                    offset: Offset(0, 1),
                  ),
                ]
              : null,
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
            color: isSelected ? const Color(0xFF063B29) : const Color(0xFF6B7280),
          ),
        ),
      ),
    );
  }
}

class _RedesignedStayCard extends StatelessWidget {
  const _RedesignedStayCard({
    required this.booking,
    required this.isCurrentStay,
    required this.onTap,
  });

  final Map<String, dynamic> booking;
  final bool isCurrentStay;
  final VoidCallback onTap;

  String _fmtDate(String? raw) {
    if (raw == null || raw.isEmpty) return '—';
    final DateTime? d = DateTime.tryParse(raw);
    if (d == null) return raw;
    const List<String> months = <String>[
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ];
    return '${d.day} ${months[d.month - 1]} ${d.year}';
  }

  int _calculateNights(String? ci, String? co) {
    if (ci == null || co == null) return 1;
    final DateTime? d1 = DateTime.tryParse(ci);
    final DateTime? d2 = DateTime.tryParse(co);
    if (d1 == null || d2 == null) return 1;
    final int diff = d2.difference(d1).inDays;
    return diff > 0 ? diff : 1;
  }

  @override
  Widget build(BuildContext context) {
    final String rawTitle = booking['propertyTitle']?.toString() ?? '';
    final String city = booking['city']?.toString() ?? '';
    final String propertyType = booking['propertyType']?.toString() ?? 'Stay';
    final String roomCount = booking['roomCount']?.toString() ?? '';

    // Automated fallback title (e.g. "2-Bed Flat • Wuse 2")
    final String fallbackTitle = [
      if (roomCount.isNotEmpty) '$roomCount-Bed $propertyType' else propertyType,
      if (city.isNotEmpty) city,
    ].join(' • ');

    final String displayTitle = (rawTitle.isEmpty ||
            rawTitle.toLowerCase() == 'untitled' ||
            rawTitle.toLowerCase() == 'property')
        ? (fallbackTitle.isNotEmpty ? fallbackTitle : 'Ilé Property')
        : rawTitle;

    final String guestFirst = booking['guestFirstName']?.toString() ?? '';
    final String guestLast = booking['guestLastName']?.toString() ?? '';
    final String guest = '$guestFirst $guestLast'.trim();
    final String rawCover = booking['coverImage']?.toString() ??
        booking['propertyCover']?.toString() ??
        '';
    final String cover = resolveMediaUrl(rawCover);

    final String checkInStr = booking['checkInDate']?.toString() ?? '';
    final String checkOutStr = booking['checkOutDate']?.toString() ?? '';
    final int nights = _calculateNights(checkInStr, checkOutStr);

    final String status =
        (booking['bookingStatus'] ?? booking['status'] ?? '').toString().toUpperCase();

    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: const Color(0xFFE5E7EB)),
            boxShadow: const <BoxShadow>[
              BoxShadow(
                color: Color(0x06000000),
                blurRadius: 10,
                offset: Offset(0, 2),
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              // Top Row: 48x48 Thumbnail + Property Title & Guest + Right Chevron
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: <Widget>[
                  ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: cover.isNotEmpty
                        ? Image.network(
                            cover,
                            width: 48,
                            height: 48,
                            fit: BoxFit.cover,
                            errorBuilder: (_, _, _) => _ThumbnailPlaceholder(),
                          )
                        : _ThumbnailPlaceholder(),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          displayTitle,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF141917),
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          guest.isNotEmpty ? 'Guest: $guest' : 'Confirmed reservation',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 13,
                            color: Color(0xFF6B7280),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  const Icon(
                    Icons.chevron_right_rounded,
                    size: 22,
                    color: Color(0xFF9CA3AF),
                  ),
                ],
              ),

              const SizedBox(height: 12),

              // Middle: Check-in / Check-out with Calendar Icons + Duration Pill
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  color: const Color(0xFFF9FAFB),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFF3F4F6)),
                ),
                child: Row(
                  children: <Widget>[
                    // Check-in
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          const Row(
                            children: <Widget>[
                              Icon(
                                Icons.calendar_today_outlined,
                                size: 12,
                                color: Color(0xFF063B29),
                              ),
                              SizedBox(width: 4),
                              Text(
                                'CHECK-IN',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  letterSpacing: 0.5,
                                  color: Color(0xFF6B7280),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 3),
                          Text(
                            _fmtDate(checkInStr),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: Color(0xFF141917),
                            ),
                          ),
                        ],
                      ),
                    ),

                    // Nights Pill in Center
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: const Color(0xFFE8F5E9),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFFC8E6C9)),
                      ),
                      child: Text(
                        '$nights ${nights == 1 ? 'Night' : 'Nights'}',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF063B29),
                        ),
                      ),
                    ),

                    const SizedBox(width: 8),

                    // Check-out
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: <Widget>[
                          const Row(
                            mainAxisAlignment: MainAxisAlignment.end,
                            children: <Widget>[
                              Icon(
                                Icons.calendar_today_outlined,
                                size: 12,
                                color: Color(0xFF063B29),
                              ),
                              SizedBox(width: 4),
                              Text(
                                'CHECK-OUT',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  letterSpacing: 0.5,
                                  color: Color(0xFF6B7280),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 3),
                          Text(
                            _fmtDate(checkOutStr),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: Color(0xFF141917),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 10),

              // Bottom status pill and tap action hint
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: <Widget>[
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: isCurrentStay
                          ? const Color(0xFFEFF6FF)
                          : const Color(0xFFF0FDF4),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      isCurrentStay
                          ? 'Staying now'
                          : HostMessages.bookingStatusLabel(status),
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: isCurrentStay
                            ? const Color(0xFF1D4ED8)
                            : const Color(0xFF063B29),
                      ),
                    ),
                  ),
                  const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Text(
                        'View details',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: Color(0xFF063B29),
                        ),
                      ),
                      SizedBox(width: 2),
                      Icon(
                        Icons.arrow_forward_rounded,
                        size: 13,
                        color: Color(0xFF063B29),
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ThumbnailPlaceholder extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(
      width: 48,
      height: 48,
      decoration: BoxDecoration(
        color: const Color(0xFFEDF5F2),
        borderRadius: BorderRadius.circular(10),
      ),
      child: const Center(
        child: Icon(
          Icons.apartment_rounded,
          size: 24,
          color: Color(0xFF063B29),
        ),
      ),
    );
  }
}

// ============================================================================
// 4. Performance Mini-Widgets
// ============================================================================

class _PerformanceMiniWidgets extends StatelessWidget {
  const _PerformanceMiniWidgets({
    required this.occupancyRate,
    required this.totalBookings,
  });

  final double occupancyRate;
  final int totalBookings;

  @override
  Widget build(BuildContext context) {
    final int percentage = (occupancyRate * 100).round();

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE5E7EB)),
        boxShadow: const <BoxShadow>[
          BoxShadow(
            color: Color(0x06000000),
            blurRadius: 10,
            offset: Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          // Occupancy Header Row
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: <Widget>[
              const Text(
                'Occupancy rate (30 days)',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: Color(0xFF141917),
                ),
              ),
              Text(
                '$percentage%',
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                  color: Color(0xFF063B29),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),

          // Occupancy Progress Track
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: LinearProgressIndicator(
              value: occupancyRate.clamp(0.0, 1.0),
              minHeight: 8,
              backgroundColor: const Color(0xFFE5E7EB),
              valueColor: const AlwaysStoppedAnimation<Color>(Color(0xFF063B29)),
            ),
          ),

          const SizedBox(height: 14),
          const Divider(height: 1, color: Color(0xFFF3F4F6)),
          const SizedBox(height: 12),

          // Total Bookings Completed
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: <Widget>[
              const Text(
                'Total bookings completed',
                style: TextStyle(
                  fontSize: 13,
                  color: Color(0xFF6B7280),
                ),
              ),
              Text(
                '$totalBookings',
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: Color(0xFF141917),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

// ============================================================================
// 5. Financial Overview Mini-Widget
// ============================================================================

class _FinancialOverviewCard extends StatelessWidget {
  const _FinancialOverviewCard({
    required this.wallet,
    required this.onTap,
  });

  final Map<String, dynamic>? wallet;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final Map<String, dynamic>? balances = wallet?['balances'] is Map
        ? Map<String, dynamic>.from(wallet!['balances'] as Map)
        : null;
    final int available =
        ((balances?['available'] ?? wallet?['availableBalance']) as num?)
                ?.toInt() ??
            0;
    final int pending =
        ((balances?['pending'] ?? wallet?['pendingPayouts']) as num?)
                ?.toInt() ??
            0;

    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: const Color(0xFFE5E7EB)),
            boxShadow: const <BoxShadow>[
              BoxShadow(
                color: Color(0x06000000),
                blurRadius: 10,
                offset: Offset(0, 2),
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              const Text(
                'Available balance',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: Color(0xFF6B7280),
                  letterSpacing: 0.2,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                '₦${IleFormatters.formatInteger(available)}',
                style: const TextStyle(
                  fontSize: 24,
                  fontWeight: FontWeight.w700,
                  color: Color(0xFF141917),
                  letterSpacing: -0.3,
                ),
              ),
              const SizedBox(height: 12),
              const Divider(height: 1, color: Color(0xFFF3F4F6)),
              const SizedBox(height: 10),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: <Widget>[
                  const Text(
                    'Pending earnings',
                    style: TextStyle(
                      fontSize: 13,
                      color: Color(0xFF6B7280),
                    ),
                  ),
                  Text(
                    '₦${IleFormatters.formatInteger(pending)}',
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF141917),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ============================================================================
// Error & Skeleton Views
// ============================================================================

class _ErrorView extends StatelessWidget {
  const _ErrorView({required this.message, required this.onRetry});
  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            const Text(
              'Could not load dashboard',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w600,
                color: Color(0xFF141917),
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: AppSpacing.xs),
            Text(
              message,
              style: const TextStyle(
                fontSize: 13,
                color: Color(0xFF6B7280),
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: AppSpacing.md),
            TextButton(
              onPressed: onRetry,
              child: const Text(
                'Try again',
                style: TextStyle(color: Color(0xFF063B29)),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DashboardSkeleton extends StatelessWidget {
  const _DashboardSkeleton();

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.screenHorizontal,
        20,
        AppSpacing.screenHorizontal,
        36,
      ),
      children: const <Widget>[
        SkeletonBox(height: 28, width: 180),
        SizedBox(height: 6),
        SkeletonBox(height: 14, width: 220),

        SizedBox(height: 24),
        SkeletonBox(height: 12, width: 120),
        SizedBox(height: 10),
        SkeletonBox(height: 76),

        SizedBox(height: 28),
        SkeletonBox(height: 12, width: 100),
        SizedBox(height: 12),
        SkeletonBox(height: 40),
        SizedBox(height: 12),
        SkeletonBox(height: 140),

        SizedBox(height: 28),
        SkeletonBox(height: 12, width: 110),
        SizedBox(height: 10),
        SkeletonBox(height: 80),

        SizedBox(height: 28),
        SkeletonBox(height: 12, width: 130),
        SizedBox(height: 10),
        SkeletonBox(height: 90),
      ],
    );
  }
}
