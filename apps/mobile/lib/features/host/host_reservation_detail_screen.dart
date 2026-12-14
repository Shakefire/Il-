import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/utils/formatters.dart';
import '../../shared/widgets/ile_button.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import 'host_chrome.dart';

/// Host reservation / stay detail view — supports responding to PENDING_HOST
/// requests from push deep links as well as tracking confirmed check-in status.
class HostReservationDetailScreen extends StatefulWidget {
  const HostReservationDetailScreen({
    super.key,
    required this.bookingId,
  });

  final String bookingId;

  @override
  State<HostReservationDetailScreen> createState() =>
      _HostReservationDetailScreenState();
}

class _HostReservationDetailScreenState
    extends State<HostReservationDetailScreen> {
  bool _loading = true;
  bool _submitting = false;
  String? _error;
  String? _notice;
  Map<String, dynamic>? _booking;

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
      final List<Map<String, dynamic>> rows =
          await context.read<IleApi>().getHostBookings();
      Map<String, dynamic>? match;
      for (final Map<String, dynamic> b in rows) {
        if (b['id']?.toString() == widget.bookingId) {
          match = b;
          break;
        }
      }
      if (!mounted) return;
      if (match == null) {
        setState(() {
          _error = 'Reservation not found for this host account.';
          _loading = false;
        });
        return;
      }
      setState(() {
        _booking = match;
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
        _error = 'We couldn\'t load this reservation right now. Please try again.';
        _loading = false;
      });
    }
  }

  Future<void> _acceptRequest() async {
    setState(() {
      _submitting = true;
      _notice = null;
    });
    try {
      await context.read<IleApi>().acceptHostBooking(widget.bookingId);
      if (!mounted) return;
      setState(() => _notice = 'Accepted — guest can proceed to payment.');
      await _load();
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() => _notice = err.message);
    } catch (_) {
      if (!mounted) return;
      setState(() => _notice = 'Could not accept request right now. Please try again.');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _declineRequest() async {
    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        title: const Text('Decline booking request?'),
        content: const Text(
          'The guest will be notified that their request was declined and these dates will remain open.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Keep request'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Decline'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() {
      _submitting = true;
      _notice = null;
    });
    try {
      await context.read<IleApi>().declineHostBooking(widget.bookingId);
      if (!mounted) return;
      setState(() => _notice = 'Request declined.');
      await _load();
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() => _notice = err.message);
    } catch (_) {
      if (!mounted) return;
      setState(() => _notice = 'Could not decline request right now. Please try again.');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final Map<String, dynamic>? b = _booking;
    final String status =
        (b?['bookingStatus'] ?? b?['status'] ?? '').toString();
    final bool guestCheckedIn = b?['guestCheckInConfirmed'] == true ||
        b?['guestCheckInConfirmedAt'] != null;
    final String guestName =
        '${b?['guestFirstName'] ?? ''} ${b?['guestLastName'] ?? ''}'.trim();

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: const HostChromeAppBar(
        title: 'Stay details',
        showBack: true,
        showProfile: false,
      ),
      body: _loading
          ? const Center(child: IleLoadingIndicator())
          : _error != null
              ? IleErrorState(
                  title: 'Could not load stay',
                  message: _error!,
                  onRetry: _load,
                )
              : ListView(
                  padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
                  children: <Widget>[
                    Row(
                      children: <Widget>[
                        Expanded(
                          child: Text(
                            b?['referenceCode']?.toString() ?? '',
                            style: AppTypography.sectionHeading,
                          ),
                        ),
                        HostStatusChip(
                          kind: HostStatusChipKind.booking,
                          label: status,
                          tone: toneForBookingStatus(status),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.md),
                    if (status.toUpperCase() == 'PENDING_HOST') ...<Widget>[
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(AppSpacing.md),
                        decoration: BoxDecoration(
                          color: AppColors.warningBg,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: AppColors.warningBorder,
                          ),
                        ),
                        child: Text(
                          'Action required — accept or decline this booking request before it expires so dates stay accurate.',
                          style: AppTypography.supporting.copyWith(
                            color: AppColors.foreground,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.md),
                    ],
                    _Row(
                      label: 'Guest',
                      value: guestName.isEmpty ? 'Guest' : guestName,
                    ),
                    _Row(
                      label: 'Contact',
                      value: status.toUpperCase() == 'CONFIRMED' ||
                              status.toUpperCase() == 'COMPLETED'
                          ? (b?['guestPhone']?.toString() ??
                              b?['guestEmail']?.toString() ??
                              'Available after confirmation')
                          : 'Shared after guest payment is confirmed',
                    ),
                    _Row(
                      label: 'Property',
                      value: b?['propertyTitle']?.toString() ?? '—',
                    ),
                    _Row(
                      label: 'Dates',
                      value:
                          '${b?['checkInDate'] ?? '—'} → ${b?['checkOutDate'] ?? '—'}',
                    ),
                    _Row(
                      label: 'Guests',
                      value: '${b?['guestCount'] ?? '—'}',
                    ),
                    _Row(
                      label: 'Your earnings',
                      value:
                          '₦${IleFormatters.formatInteger((b?['hostNetAmount'] as num?)?.toInt() ?? 0)}',
                    ),
                    if (_notice != null) ...<Widget>[
                      const SizedBox(height: AppSpacing.md),
                      Container(
                        padding: const EdgeInsets.all(AppSpacing.sm),
                        decoration: BoxDecoration(
                          color: AppColors.emeraldLight,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(_notice!, style: AppTypography.supporting),
                      ),
                    ],
                    if (status.toUpperCase() == 'PENDING_HOST') ...<Widget>[
                      const SizedBox(height: AppSpacing.lg),
                      Row(
                        children: <Widget>[
                          Expanded(
                            child: IleButton(
                              label: 'Accept request',
                              onPressed: _submitting ? null : _acceptRequest,
                              isLoading: _submitting,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          Expanded(
                            child: IleButton(
                              label: 'Decline',
                              onPressed: _submitting ? null : _declineRequest,
                              variant: IleButtonVariant.secondary,
                            ),
                          ),
                        ],
                      ),
                    ],
                    const SizedBox(height: AppSpacing.lg),
                    Text('Check-in', style: AppTypography.sectionHeading),
                    const SizedBox(height: AppSpacing.sm),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(AppSpacing.md),
                      decoration: BoxDecoration(
                        color: guestCheckedIn
                            ? AppColors.successBg
                            : AppColors.surfaceMuted,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(
                            guestCheckedIn
                                ? 'Guest confirmed arrival'
                                : 'Waiting for guest check-in',
                            style: AppTypography.bodyMedium,
                          ),
                          const SizedBox(height: 4),
                          Text(
                            guestCheckedIn
                                ? 'Confirmed at ${b?['guestCheckInConfirmedAt']}'
                                : 'Your guest will confirm arrival from their app once they check in.',
                            style: AppTypography.supporting,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          SizedBox(
            width: 96,
            child: Text(label, style: AppTypography.caption),
          ),
          Expanded(child: Text(value, style: AppTypography.body)),
        ],
      ),
    );
  }
}
