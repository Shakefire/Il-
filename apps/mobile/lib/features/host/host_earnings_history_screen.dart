import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/host_messages.dart';
import '../../core/utils/formatters.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import 'host_chrome.dart';

/// Full payment history with filter chips.
class HostEarningsHistoryScreen extends StatefulWidget {
  const HostEarningsHistoryScreen({super.key, this.initialWallet});

  /// Pre-loaded wallet data passed from Earnings page (may be null, triggers reload).
  final Map<String, dynamic>? initialWallet;

  @override
  State<HostEarningsHistoryScreen> createState() =>
      _HostEarningsHistoryScreenState();
}

class _HostEarningsHistoryScreenState
    extends State<HostEarningsHistoryScreen> {
  bool _loading = false;
  bool _balancesVisible = true;
  String? _error;
  String _filter = 'All';
  Map<String, dynamic>? _wallet;

  static const List<String> _filters = <String>[
    'All',
    'Earnings',
    'Withdrawals',
    'Pending',
    'Successful',
    'Failed',
  ];

  @override
  void initState() {
    super.initState();
    if (widget.initialWallet != null) {
      _wallet = widget.initialWallet;
    } else {
      _load();
    }
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final IleApi api = context.read<IleApi>();
      final List<dynamic> results = await Future.wait<dynamic>([
        api.getHostWallet(),
        api.getHostPayouts(),
      ]);
      if (!mounted) return;
      final Map<String, dynamic> res =
          Map<String, dynamic>.from(results[0] as Map);
      final Map<String, dynamic> wallet = res['wallet'] is Map
          ? Map<String, dynamic>.from(res['wallet'] as Map)
          : res;
      final List<dynamic> walletHistory =
          (wallet['history'] as List<dynamic>?) ?? <dynamic>[];
      final List<Map<String, dynamic>> payouts =
          (results[1] as List).cast<Map<String, dynamic>>();
      if (walletHistory.isEmpty && payouts.isNotEmpty) {
        wallet['history'] = payouts
            .map((Map<String, dynamic> p) => <String, dynamic>{
                  ...p,
                  'displayStatus': HostMessages.payoutStatusLabel(
                    p['status']?.toString() ?? '',
                  ),
                  'accountNumberMasked':
                      p['accountNumberMasked'] ?? p['accountNumber'],
                })
            .toList();
      }
      setState(() {
        _wallet = wallet;
        _loading = false;
      });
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

  String _fmt(int amount) {
    if (!_balancesVisible) return '₦••••';
    return '₦${IleFormatters.formatInteger(amount)}';
  }

  List<Map<String, dynamic>> get _filtered {
    final List<dynamic> history =
        (_wallet?['history'] as List<dynamic>?) ?? <dynamic>[];
    return history
        .whereType<Map>()
        .map((Map e) => Map<String, dynamic>.from(e))
        .where((Map<String, dynamic> item) {
          final String status =
              (item['status']?.toString() ?? '').toUpperCase();
          final String transfer =
              (item['transferStatus']?.toString() ?? '').toUpperCase();
          final String mode =
              (item['payoutMode']?.toString() ?? '').toUpperCase();
          switch (_filter) {
            case 'Earnings':
              return status == 'HELD' ||
                  status == 'READY_FOR_PAYOUT' ||
                  status == 'PAID';
            case 'Withdrawals':
              return status == 'PROCESSING' ||
                  transfer == 'SUCCESS' ||
                  transfer == 'FAILED' ||
                  transfer == 'REVERSED' ||
                  mode.isNotEmpty;
            case 'Pending':
              return status == 'HELD' || status == 'READY_FOR_PAYOUT';
            case 'Successful':
              return status == 'PAID' || transfer == 'SUCCESS';
            case 'Failed':
              return transfer == 'FAILED' || transfer == 'REVERSED';
            default:
              return true;
          }
        })
        .toList();
  }

  static bool _isWithdrawal(Map<String, dynamic> item) {
    final String status = (item['status']?.toString() ?? '').toUpperCase();
    final String transfer =
        (item['transferStatus']?.toString() ?? '').toUpperCase();
    final String mode = (item['payoutMode']?.toString() ?? '').toUpperCase();
    return status == 'PROCESSING' ||
        transfer == 'SUCCESS' ||
        transfer == 'FAILED' ||
        transfer == 'REVERSED' ||
        mode.isNotEmpty;
  }

  static String _maskAcct(String? raw) {
    if (raw == null || raw.isEmpty) return '••••';
    if (raw.contains('*') || raw.contains('•')) return raw;
    if (raw.length >= 4) return '••••${raw.substring(raw.length - 4)}';
    return raw;
  }

  static String _shortDate(String iso) {
    try {
      final DateTime dt = DateTime.parse(iso).toLocal();
      const List<String> months = <String>[
        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
        'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
      ];
      return '${dt.day} ${months[dt.month - 1]} ${dt.year}';
    } catch (_) {
      return iso.length > 10 ? iso.substring(0, 10) : iso;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: HostChromeAppBar(
        title: 'Payment History',
        showBack: true,
        showProfile: false,
        actions: <Widget>[
          HostChromeActionButton(
            tooltip: _balancesVisible ? 'Hide amounts' : 'Show amounts',
            onTap: () =>
                setState(() => _balancesVisible = !_balancesVisible),
            child: Icon(
              _balancesVisible
                  ? Icons.visibility_outlined
                  : Icons.visibility_off_outlined,
              color: EditorialColors.ink,
              size: 20,
            ),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: IleLoadingIndicator())
          : _error != null
              ? IleErrorState(
                  title: 'Could not load history',
                  message: _error!,
                  onRetry: _load,
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  child: Column(
                    children: <Widget>[
                      SizedBox(
                        height: 48,
                        child: ListView.separated(
                          padding: const EdgeInsets.symmetric(
                            horizontal: AppSpacing.screenHorizontal,
                            vertical: AppSpacing.xs,
                          ),
                          scrollDirection: Axis.horizontal,
                          itemCount: _filters.length,
                          separatorBuilder: (_, _) =>
                              const SizedBox(width: AppSpacing.xs),
                          itemBuilder: (BuildContext context, int index) {
                            final String f = _filters[index];
                            final bool selected = _filter == f;
                            return FilterChip(
                              label: Text(f),
                              selected: selected,
                              onSelected: (_) =>
                                  setState(() => _filter = f),
                              selectedColor: AppColors.emeraldLight,
                              checkmarkColor: AppColors.emerald,
                              labelStyle: AppTypography.caption.copyWith(
                                color: selected
                                    ? AppColors.emerald
                                    : AppColors.foregroundSecondary,
                                fontWeight: selected
                                    ? FontWeight.w600
                                    : FontWeight.w400,
                              ),
                            );
                          },
                        ),
                      ),
                      Expanded(
                        child: _filtered.isEmpty
                            ? Center(
                                child: Text(
                                  'No $_filter activity.',
                                  style: AppTypography.supporting,
                                ),
                              )
                            : ListView.separated(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: AppSpacing.screenHorizontal,
                                  vertical: AppSpacing.sm,
                                ),
                                itemCount: _filtered.length,
                                separatorBuilder: (_, _) => Divider(
                                  height: 1,
                                  thickness: 1,
                                  color: AppColors.borderSubtle,
                                ),
                                itemBuilder:
                                    (BuildContext context, int index) {
                                  final Map<String, dynamic> item =
                                      _filtered[index];
                                  final bool isW = _isWithdrawal(item);
                                  final int amount =
                                      (item['amount'] as num?)?.toInt() ?? 0;
                                  final String when =
                                      item['createdAt']?.toString() ??
                                          item['disbursedAt']?.toString() ??
                                          '';
                                  final String desc = isW
                                      ? (item['bankName']?.toString() ??
                                          item['displayStatus']?.toString() ??
                                          'Withdrawal')
                                      : (item['propertyName']?.toString() ??
                                          item['displayStatus']?.toString() ??
                                          HostMessages.payoutStatusLabel(
                                            item['status']?.toString() ?? '',
                                          ));
                                  final String sub = isW
                                      ? _maskAcct(
                                          item['accountNumberMasked']
                                                  ?.toString() ??
                                              item['accountNumber']
                                                  ?.toString(),
                                        )
                                      : (when.isNotEmpty
                                          ? _shortDate(when)
                                          : '');
                                  final String statusLabel =
                                      item['displayStatus']?.toString() ??
                                          item['status']?.toString() ??
                                          '';
                                  final String transferState =
                                      (item['transferStatus']?.toString() ?? '').toUpperCase();
                                  final String? failureNote =
                                      (transferState == 'FAILED' || transferState == 'REVERSED')
                                          ? (item['transferFailureReason']?.toString().trim().isNotEmpty == true
                                              ? item['transferFailureReason']!.toString().trim()
                                              : 'Transfer did not complete — funds returned to Available.')
                                          : (item['exceptionReason']?.toString().trim().isNotEmpty == true
                                              ? item['exceptionReason']!.toString().trim()
                                              : null);

                                  return Padding(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: AppSpacing.sm,
                                    ),
                                    child: Row(
                                      children: <Widget>[
                                        Container(
                                          width: 36,
                                          height: 36,
                                          decoration: BoxDecoration(
                                            color: isW
                                                ? AppColors.surfaceMuted
                                                : AppColors.emeraldLight,
                                            borderRadius:
                                                BorderRadius.circular(10),
                                          ),
                                          child: Icon(
                                            isW
                                                ? Icons.arrow_upward_rounded
                                                : Icons.arrow_downward_rounded,
                                            size: 18,
                                            color: isW
                                                ? AppColors.foregroundSecondary
                                                : AppColors.emerald,
                                          ),
                                        ),
                                        const SizedBox(width: AppSpacing.sm),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: <Widget>[
                                              Text(
                                                desc,
                                                style: AppTypography.bodyMedium,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                              ),
                                              if (sub.isNotEmpty ||
                                                  statusLabel.isNotEmpty)
                                                Text(
                                                  <String>[
                                                    if (statusLabel.isNotEmpty)
                                                      statusLabel,
                                                    if (sub.isNotEmpty) sub,
                                                  ].join(' · '),
                                                  style: AppTypography.caption.copyWith(
                                                    color: failureNote != null
                                                        ? AppColors.criticalText
                                                        : AppColors.foregroundSecondary,
                                                  ),
                                                  maxLines: 1,
                                                  overflow:
                                                      TextOverflow.ellipsis,
                                                ),
                                              if (failureNote != null)
                                                Padding(
                                                  padding: const EdgeInsets.only(top: 2),
                                                  child: Text(
                                                    failureNote,
                                                    style: AppTypography.caption.copyWith(
                                                      color: AppColors.criticalText,
                                                    ),
                                                    maxLines: 2,
                                                    overflow: TextOverflow.ellipsis,
                                                  ),
                                                ),
                                            ],
                                          ),
                                        ),
                                        const SizedBox(width: AppSpacing.sm),
                                        Text(
                                          '${isW ? '−' : '+'}${_fmt(amount)}',
                                          style:
                                              AppTypography.bodyMedium.copyWith(
                                            color: isW
                                                ? AppColors.foreground
                                                : AppColors.emerald,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ],
                                    ),
                                  );
                                },
                              ),
                      ),
                    ],
                  ),
                ),
    );
  }
}
