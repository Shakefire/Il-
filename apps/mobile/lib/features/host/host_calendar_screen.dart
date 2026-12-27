import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../shared/widgets/editorial_chrome.dart';
import '../../shared/widgets/ile_button.dart';
import '../../shared/widgets/ile_empty_state.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import 'host_chrome.dart';
import 'host_discounts_screen.dart';

/// Monthly calendar management screen with multi-property switcher,
/// interactive date range blocking, conflict protection, and unblocking.
class HostCalendarScreen extends StatefulWidget {
  const HostCalendarScreen({
    super.key,
    this.initialPropertyId,
  });

  final String? initialPropertyId;

  @override
  State<HostCalendarScreen> createState() => _HostCalendarScreenState();
}

class _HostCalendarScreenState extends State<HostCalendarScreen> {
  bool _loading = true;
  bool _loadingBlocks = false;
  bool _blocking = false;
  String? _error;
  String? _notice;
  String? _conflictError;

  List<Map<String, dynamic>> _properties = <Map<String, dynamic>>[];
  String? _selectedPropertyId;
  List<Map<String, dynamic>> _blocks = <Map<String, dynamic>>[];

  DateTime _month = DateTime(DateTime.now().year, DateTime.now().month);
  DateTime? _rangeStart;
  DateTime? _rangeEnd;

  @override
  void initState() {
    super.initState();
    _bootstrap();
  }

  Future<void> _bootstrap() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final List<Map<String, dynamic>> props =
          await context.read<IleApi>().getHostProperties();

      if (!mounted) return;

      String? targetId = widget.initialPropertyId;
      if (targetId == null || !props.any((p) => p['id']?.toString() == targetId)) {
        targetId = props.isNotEmpty ? props.first['id']?.toString() : null;
      }

      setState(() {
        _properties = props;
        _selectedPropertyId = targetId;
        _loading = false;
      });

      if (targetId != null) {
        await _loadBlocks(targetId);
      }
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.message;
        _loading = false;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.toString();
        _loading = false;
      });
    }
  }

  Future<void> _loadBlocks(String propertyId) async {
    setState(() {
      _loadingBlocks = true;
      _conflictError = null;
    });

    try {
      final Map<String, dynamic> res =
          await context.read<IleApi>().getHostPropertyAvailability(propertyId);
      final List<dynamic> raw =
          (res['blocks'] as List<dynamic>?) ?? <dynamic>[];

      if (!mounted) return;
      setState(() {
        _blocks = raw
            .whereType<Map>()
            .map((Map e) => Map<String, dynamic>.from(e))
            .toList();
        _loadingBlocks = false;
      });
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _notice = err.message;
        _loadingBlocks = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loadingBlocks = false);
    }
  }

  String _ymd(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  Map<String, dynamic>? _findBlockForDay(DateTime day) {
    final String key = _ymd(day);
    for (final Map<String, dynamic> b in _blocks) {
      final String start = b['startDate']?.toString() ?? '';
      final String end = b['endDate']?.toString() ?? '';
      if (start.isEmpty || end.isEmpty) continue;
      // Start is inclusive, end is exclusive for stay blocks
      if (key.compareTo(start) >= 0 && key.compareTo(end) < 0) {
        return b;
      }
    }
    return null;
  }

  _DayState _stateFor(DateTime day) {
    final Map<String, dynamic>? b = _findBlockForDay(day);
    if (b == null) return _DayState.open;

    final String type = (b['type']?.toString() ?? '').toUpperCase();
    if (type.contains('RESERV') ||
        type.contains('BOOK') ||
        type.contains('HOLD')) {
      return _DayState.booked;
    }
    return _DayState.blocked;
  }

  void _handleDayTap(DateTime day) {
    final DateTime now = DateTime.now();
    final DateTime today = DateTime(now.year, now.month, now.day);
    if (DateTime(day.year, day.month, day.day).isBefore(today)) {
      return;
    }
    final Map<String, dynamic>? block = _findBlockForDay(day);

    if (block != null) {
      final String type = (block['type']?.toString() ?? '').toUpperCase();
      final bool isManual = type.contains('MANUAL') || !type.contains('RESERV');

      if (isManual) {
        _showUnblockDialog(block);
      } else {
        _showGuestReservationDialog(block);
      }
      return;
    }

    // Open date selection
    setState(() {
      _conflictError = null;
      _notice = null;

      if (_rangeStart == null || (_rangeStart != null && _rangeEnd != null)) {
        _rangeStart = day;
        _rangeEnd = null;
      } else if (day.isBefore(_rangeStart!)) {
        _rangeStart = day;
        _rangeEnd = null;
      } else if (day.isAtSameMomentAs(_rangeStart!)) {
        // Tapping the same date again clears selection
        _rangeStart = null;
        _rangeEnd = null;
      } else {
        _rangeEnd = day;
      }
    });
  }

  Future<void> _confirmAndBlockDates() async {
    final String? id = _selectedPropertyId;
    if (id == null || _rangeStart == null) return;

    final DateTime start = _rangeStart!;
    final DateTime inclusiveEnd = _rangeEnd ?? start;
    // Backend stores endDate as an exclusive checkout boundary.
    final DateTime exclusiveEnd = inclusiveEnd.add(const Duration(days: 1));

    setState(() {
      _blocking = true;
      _conflictError = null;
      _notice = null;
    });

    try {
      await context.read<IleApi>().blockHostPropertyDates(
            propertyId: id,
            startDate: _ymd(start),
            endDate: _ymd(exclusiveEnd),
          );

      if (!mounted) return;
      setState(() {
        _notice = _rangeEnd == null
            ? 'Date ${_ymd(start)} blocked.'
            : 'Dates ${_ymd(start)} → ${_ymd(inclusiveEnd)} successfully blocked.';
        _rangeStart = null;
        _rangeEnd = null;
      });

      await _loadBlocks(id);
    } on ApiException catch (err) {
      if (!mounted) return;
      // Conflict detection (409 or ACTIVE_RESERVATION_CONFLICT)
      if (err.statusCode == 409 ||
          err.message.contains('active guest holds') ||
          err.message.contains('conflict')) {
        setState(() {
          _conflictError =
              'Cannot block dates that contain active guest holds or confirmed reservations.';
        });
      } else {
        setState(() => _conflictError = err.message);
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _conflictError = 'We couldn\'t block those dates right now. Please try again.';
      });
    } finally {
      if (mounted) setState(() => _blocking = false);
    }
  }

  Future<void> _unblock(String blockId, String start, String end) async {
    final String? id = _selectedPropertyId;
    if (id == null) return;

    try {
      await context.read<IleApi>().unblockHostPropertyDates(
            propertyId: id,
            blockId: blockId,
          );

      if (!mounted) return;
      setState(() {
        _notice = 'Dates $start → $end reopened for guest bookings.';
        _conflictError = null;
      });

      await _loadBlocks(id);
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() => _conflictError = err.message);
    }
  }

  void _showUnblockDialog(Map<String, dynamic> block) {
    final String start = block['startDate']?.toString() ?? '';
    final String end = block['endDate']?.toString() ?? '';
    final String blockId = block['id']?.toString() ?? '';

    showDialog<void>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Row(
          children: <Widget>[
            Icon(Icons.lock_open, color: AppColors.brandPrimary),
            SizedBox(width: 8),
            Text('Reopen Dates?'),
          ],
        ),
        content: Text(
          'These dates are currently manually blocked by you:\n$start → $end\n\nWould you like to remove the block and make these dates available for guest bookings?',
          style: AppTypography.body,
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Keep blocked'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.brandPrimary,
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(8),
              ),
            ),
            onPressed: () {
              Navigator.of(ctx).pop();
              _unblock(blockId, start, end);
            },
            child: const Text('Reopen Dates'),
          ),
        ],
      ),
    );
  }

  void _showGuestReservationDialog(Map<String, dynamic> block) {
    final String start = block['startDate']?.toString() ?? '';
    final String end = block['endDate']?.toString() ?? '';

    showDialog<void>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Row(
          children: <Widget>[
            Icon(Icons.event_available, color: AppColors.infoText),
            SizedBox(width: 8),
            Text('Guest Reservation'),
          ],
        ),
        content: Text(
          'Active guest stay: $start → $end.\n\nConfirmed guest reservations cannot be unblocked manually from the calendar.',
          style: AppTypography.body,
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  // ── UI Build ──────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final DateTime firstDayOfMonth = DateTime(_month.year, _month.month, 1);
    final int daysInMonth = DateTime(_month.year, _month.month + 1, 0).day;
    final int startWeekday = firstDayOfMonth.weekday % 7; // Sunday=0

    final bool isCurrentMonth = _month.year == DateTime.now().year &&
        _month.month == DateTime.now().month;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: HostChromeAppBar(
        title: 'Calendar',
        showBack: widget.initialPropertyId != null,
        actions: <Widget>[
          if (_selectedPropertyId != null)
            HostChromeActionButton(
              tooltip: 'Manage discounts',
              onTap: () {
                final String? title = _properties
                    .cast<Map<String, dynamic>>()
                    .where((Map<String, dynamic> e) =>
                        e['id']?.toString() == _selectedPropertyId)
                    .map((Map<String, dynamic> e) => e['title']?.toString())
                    .cast<String?>()
                    .firstWhere((String? v) => v != null && v.isNotEmpty,
                        orElse: () => null);
                Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => HostDiscountsScreen(
                      propertyId: _selectedPropertyId!,
                      propertyTitle: title,
                    ),
                  ),
                );
              },
              child: const Icon(
                Icons.local_offer_outlined,
                size: 20,
                color: EditorialColors.ink,
              ),
            ),
        ],
      ),
      body: _loading
          ? const Center(child: IleLoadingIndicator())
          : _error != null
              ? IleErrorState(
                  title: 'Could not load calendar',
                  message: _error!,
                  onRetry: _bootstrap,
                )
              : _properties.isEmpty
                  ? RefreshIndicator(
                      onRefresh: _bootstrap,
                      child: ListView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.symmetric(
                          horizontal: AppSpacing.screenHorizontal,
                          vertical: 80,
                        ),
                        children: const <Widget>[
                          IleEmptyState(
                            title: 'No properties yet',
                            message:
                                'Create and save a listing draft first before managing availability.',
                            icon: Icons.calendar_month_outlined,
                          ),
                        ],
                      ),
                    )
                  : RefreshIndicator(
                      onRefresh: () async {
                        if (_selectedPropertyId != null) {
                          await _loadBlocks(_selectedPropertyId!);
                        }
                      },
                      child: ListView(
                        padding: EdgeInsets.fromLTRB(
                          AppSpacing.screenHorizontal,
                          AppSpacing.screenHorizontal,
                          AppSpacing.screenHorizontal,
                          widget.initialPropertyId == null
                              ? EditorialLayout.dockClearance(context) + 24
                              : AppSpacing.xxl,
                        ),
                        children: <Widget>[
                          // 1. Property Selector
                          _buildPropertySelector(),
                          const SizedBox(height: AppSpacing.md),

                          // 2. Month Navigation Header
                          _buildMonthHeader(isCurrentMonth),
                          const SizedBox(height: AppSpacing.sm),

                          // 3. Calendar Grid & Days
                          _buildCalendarCard(startWeekday, daysInMonth),
                          const SizedBox(height: AppSpacing.md),

                          // 4. Legend
                          _buildLegend(),
                          const SizedBox(height: AppSpacing.md),

                          // 5. Active Selection Action Box
                          if (_rangeStart != null) ...[
                            _buildSelectionBox(),
                            const SizedBox(height: AppSpacing.md),
                          ],

                          // 6. Notifications & Conflict Banners
                          if (_conflictError != null) ...[
                            _buildErrorBanner(_conflictError!),
                            const SizedBox(height: AppSpacing.md),
                          ],
                          if (_notice != null) ...[
                            _buildNoticeBanner(_notice!),
                            const SizedBox(height: AppSpacing.md),
                          ],

                          // 7. Active Blocks and Reservations Ledger
                          _buildBlocksLedger(),
                          const SizedBox(height: AppSpacing.xl),
                        ],
                      ),
                    ),
    );
  }

  // ── Property Selector ─────────────────────────────────────────────────────

  Widget _buildPropertySelector() {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.border),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<String>(
          value: _selectedPropertyId,
          isExpanded: true,
          icon: const Icon(Icons.keyboard_arrow_down, color: AppColors.foreground),
          items: _properties.map((Map<String, dynamic> p) {
            final String id = p['id']?.toString() ?? '';
            final String title = p['title']?.toString() ?? 'Listing';
            final String city = p['city']?.toString() ?? '';
            final String hood = p['neighborhood']?.toString() ?? '';
            final String location =
                hood.isNotEmpty ? '$hood, $city' : city;

            return DropdownMenuItem<String>(
              value: id,
              child: Row(
                children: <Widget>[
                  const Icon(Icons.home_outlined,
                      size: 20, color: AppColors.brandPrimary),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          title,
                          style: AppTypography.bodyMedium,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        if (location.isNotEmpty)
                          Text(
                            location,
                            style: AppTypography.caption
                                .copyWith(color: AppColors.textMuted),
                            maxLines: 1,
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            );
          }).toList(),
          onChanged: (String? value) async {
            if (value == null || value == _selectedPropertyId) return;
            setState(() {
              _selectedPropertyId = value;
              _rangeStart = null;
              _rangeEnd = null;
              _conflictError = null;
            });
            await _loadBlocks(value);
          },
        ),
      ),
    );
  }

  // ── Month Header ──────────────────────────────────────────────────────────

  Widget _buildMonthHeader(bool isCurrentMonth) {
    const List<String> monthNames = <String>[
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];

    final String monthText =
        '${monthNames[_month.month - 1]} ${_month.year}';

    return Row(
      children: <Widget>[
        IconButton(
          tooltip: 'Previous month',
          onPressed: () => setState(() {
            _month = DateTime(_month.year, _month.month - 1);
            _rangeStart = null;
            _rangeEnd = null;
          }),
          icon: const Icon(Icons.chevron_left),
        ),
        Expanded(
          child: Text(
            monthText,
            textAlign: TextAlign.center,
            style: AppTypography.sectionHeading.copyWith(fontSize: 18),
          ),
        ),
        if (!isCurrentMonth)
          TextButton(
            onPressed: () => setState(() {
              _month = DateTime(DateTime.now().year, DateTime.now().month);
              _rangeStart = null;
              _rangeEnd = null;
            }),
            child: const Text('Today'),
          ),
        IconButton(
          tooltip: 'Next month',
          onPressed: () => setState(() {
            _month = DateTime(_month.year, _month.month + 1);
            _rangeStart = null;
            _rangeEnd = null;
          }),
          icon: const Icon(Icons.chevron_right),
        ),
      ],
    );
  }

  // ── Calendar Card ─────────────────────────────────────────────────────────

  Widget _buildCalendarCard(int startWeekday, int daysInMonth) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        children: <Widget>[
          // Weekday header
          Row(
            children: const <String>['S', 'M', 'T', 'W', 'T', 'F', 'S']
                .map(
                  (String d) => Expanded(
                    child: Center(
                      child: Text(
                        d,
                        style: AppTypography.caption.copyWith(
                          fontWeight: FontWeight.w700,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ),
                  ),
                )
                .toList(),
          ),
          const SizedBox(height: 8),

          // Day cells
          if (_loadingBlocks)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 40),
              child: Center(child: IleLoadingIndicator()),
            )
          else
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: startWeekday + daysInMonth,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 7,
                mainAxisSpacing: 6,
                crossAxisSpacing: 6,
                childAspectRatio: 0.95,
              ),
              itemBuilder: (BuildContext context, int index) {
                if (index < startWeekday) {
                  return const SizedBox.shrink();
                }

                final int day = index - startWeekday + 1;
                final DateTime date =
                    DateTime(_month.year, _month.month, day);
                final String dateYmd = _ymd(date);

                final _DayState state = _stateFor(date);

                final bool inSelectedRange = _rangeStart != null &&
                    ((_rangeEnd == null &&
                            dateYmd == _ymd(_rangeStart!)) ||
                        (_rangeEnd != null &&
                            dateYmd.compareTo(_ymd(_rangeStart!)) >= 0 &&
                            dateYmd.compareTo(_ymd(_rangeEnd!)) <= 0));

                Color bgColor;
                Color textColor;
                IconData? stateIcon;
                Border? border;

                if (inSelectedRange) {
                  bgColor = AppColors.emeraldLight;
                  textColor = AppColors.brandPrimary;
                  border = Border.all(color: AppColors.brandPrimary, width: 2);
                } else {
                  switch (state) {
                    case _DayState.open:
                      bgColor = AppColors.surfaceMuted;
                      textColor = AppColors.foreground;
                      border = Border.all(color: AppColors.border);
                    case _DayState.blocked:
                      bgColor = AppColors.criticalBg;
                      textColor = AppColors.criticalText;
                      stateIcon = Icons.lock;
                      border = Border.all(color: AppColors.criticalBorder);
                    case _DayState.booked:
                      bgColor = AppColors.infoBg;
                      textColor = AppColors.infoText;
                      stateIcon = Icons.person;
                      border = Border.all(color: AppColors.infoBorder);
                  }
                }

                return Material(
                  color: bgColor,
                  borderRadius: BorderRadius.circular(8),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(8),
                    onTap: () => _handleDayTap(date),
                    child: Container(
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(8),
                        border: border,
                      ),
                      child: Stack(
                        alignment: Alignment.center,
                        children: <Widget>[
                          Text(
                            '$day',
                            style: AppTypography.caption.copyWith(
                              fontWeight: inSelectedRange || state != _DayState.open
                                  ? FontWeight.w700
                                  : FontWeight.normal,
                              color: textColor,
                            ),
                          ),
                          if (stateIcon != null && !inSelectedRange)
                            Positioned(
                              bottom: 2,
                              child: Icon(
                                stateIcon,
                                size: 10,
                                color: textColor,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                );
              },
            ),
        ],
      ),
    );
  }

  // ── Legend ────────────────────────────────────────────────────────────────

  Widget _buildLegend() {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppColors.border),
      ),
      child: Wrap(
        spacing: 16,
        runSpacing: 8,
        alignment: WrapAlignment.center,
        children: const <Widget>[
          _LegendItem(
            color: AppColors.surfaceMuted,
            borderColor: AppColors.border,
            label: 'Open',
          ),
          _LegendItem(
            color: AppColors.criticalBg,
            borderColor: AppColors.criticalBorder,
            label: 'Blocked by host',
          ),
          _LegendItem(
            color: AppColors.infoBg,
            borderColor: AppColors.infoBorder,
            label: 'Booked by guest',
          ),
        ],
      ),
    );
  }

  // ── Selection Action Box ──────────────────────────────────────────────────

  Widget _buildSelectionBox() {
    final DateTime start = _rangeStart!;
    final DateTime end = _rangeEnd ?? start;
    final int nights = _rangeEnd == null ? 1 : end.difference(start).inDays + 1;

    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.emeraldLight,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.brandPrimary),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: <Widget>[
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      _rangeEnd == null
                          ? 'Selected: ${_ymd(start)} (1 night)'
                          : 'Selected: ${_ymd(start)} → ${_ymd(end)}',
                      style: AppTypography.bodyMedium.copyWith(
                        fontWeight: FontWeight.w700,
                        color: AppColors.brandPrimary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      _rangeEnd == null
                          ? 'Tap an end date to block a range, or block this night.'
                          : '$nights night${nights > 1 ? 's' : ''} to block',
                      style: AppTypography.caption
                          .copyWith(color: AppColors.brandPrimary),
                    ),
                  ],
                ),
              ),
              TextButton(
                onPressed: () => setState(() {
                  _rangeStart = null;
                  _rangeEnd = null;
                }),
                child: const Text('Cancel'),
              ),
            ],
          ),
          const SizedBox(height: 10),
          IleButton(
            label: _blocking ? 'Blocking…' : 'Confirm & Block Dates',
            leading: const Icon(Icons.lock, size: 18),
            onPressed: _blocking ? null : _confirmAndBlockDates,
            isLoading: _blocking,
            isExpanded: true,
          ),
        ],
      ),
    );
  }

  // ── Blocks Ledger ─────────────────────────────────────────────────────────

  Widget _buildBlocksLedger() {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: <Widget>[
              Expanded(
                child: Text(
                  'Active blocks & stays',
                  style: AppTypography.sectionHeading,
                ),
              ),
              Text(
                '${_blocks.length} recorded',
                style: AppTypography.caption.copyWith(color: AppColors.textMuted),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          if (_blocks.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Center(
                child: Text(
                  'All dates are currently open for booking.',
                  style: AppTypography.supporting,
                ),
              ),
            )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: _blocks.length,
              separatorBuilder: (BuildContext context, int index) =>
                  const Divider(height: 12),
              itemBuilder: (BuildContext context, int i) {
                final Map<String, dynamic> b = _blocks[i];
                final String type =
                    (b['type']?.toString() ?? 'BLOCK').toUpperCase();
                final String blockId = b['id']?.toString() ?? '';
                final String start = b['startDate']?.toString() ?? '';
                final String end = b['endDate']?.toString() ?? '';

                final bool isManual =
                    type.contains('MANUAL') || !type.contains('RESERV');

                return Row(
                  children: <Widget>[
                    Icon(
                      isManual ? Icons.lock_outline : Icons.person_outline,
                      size: 20,
                      color: isManual
                          ? AppColors.criticalText
                          : AppColors.infoText,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(
                            '$start → $end',
                            style: AppTypography.bodyMedium,
                          ),
                          Text(
                            isManual
                                ? 'Manual block by host'
                                : 'Guest confirmed reservation',
                            style: AppTypography.caption.copyWith(
                              color: isManual
                                  ? AppColors.criticalText
                                  : AppColors.infoText,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (isManual)
                      TextButton.icon(
                        icon: const Icon(Icons.lock_open, size: 16),
                        label: const Text('Unblock'),
                        onPressed: () => _unblock(blockId, start, end),
                      ),
                  ],
                );
              },
            ),
        ],
      ),
    );
  }

  Widget _buildErrorBanner(String message) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.criticalBg,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppColors.criticalBorder),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          const Icon(Icons.error_outline,
              color: AppColors.criticalText, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: AppTypography.caption.copyWith(color: AppColors.criticalText),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildNoticeBanner(String message) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.successBg,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppColors.successBorder),
      ),
      child: Row(
        children: <Widget>[
          const Icon(Icons.check_circle_outline,
              color: AppColors.successText, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: AppTypography.caption.copyWith(color: AppColors.successText),
            ),
          ),
        ],
      ),
    );
  }
}

class _LegendItem extends StatelessWidget {
  const _LegendItem({
    required this.color,
    required this.borderColor,
    required this.label,
  });

  final Color color;
  final Color borderColor;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Container(
          width: 12,
          height: 12,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(3),
            border: Border.all(color: borderColor),
          ),
        ),
        const SizedBox(width: 6),
        Text(label, style: AppTypography.caption),
      ],
    );
  }
}

enum _DayState { open, blocked, booked }
