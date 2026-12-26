import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/constants/app_routes.dart';
import '../../core/host_messages.dart';
import '../../core/utils/formatters.dart';
import '../../core/utils/user_role.dart';
import '../../shared/widgets/ile_button.dart';
import '../../shared/widgets/ile_empty_state.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import 'host_chrome.dart';

/// Host wallet — projection of payout statuses (HELD / READY / PROCESSING / PAID).
class HostWalletScreen extends StatefulWidget {
  const HostWalletScreen({
    super.key,
    this.embedded = false,
  });

  /// When true (Earnings tab), hide back button and use Host chrome title.
  final bool embedded;

  @override
  State<HostWalletScreen> createState() => _HostWalletScreenState();
}

class _HostWalletScreenState extends State<HostWalletScreen> {
  bool _loading = true;
  bool _withdrawing = false;
  bool _isHost = false;
  bool _balancesVisible = true;
  String _historyFilter = 'All';
  String? _error;
  String? _notice;
  Map<String, dynamic>? _wallet;
  final TextEditingController _amountCtrl = TextEditingController();

  static const List<String> _filters = <String>[
    'All',
    'Earnings',
    'Withdrawals',
    'Pending',
    'Successful',
    'Failed',
  ];

  String _maskAmount(int amount) {
    if (_balancesVisible) {
      return '₦${IleFormatters.formatInteger(amount)}';
    }
    return '₦••••';
  }

  List<Map<String, dynamic>> _filteredHistory(List<dynamic> history) {
    return history
        .whereType<Map>()
        .map((Map e) => Map<String, dynamic>.from(e))
        .where((Map<String, dynamic> item) {
          final String status = (item['status']?.toString() ?? '').toUpperCase();
          final String transfer =
              (item['transferStatus']?.toString() ?? '').toUpperCase();
          final String mode = (item['payoutMode']?.toString() ?? '').toUpperCase();
          switch (_historyFilter) {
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

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final IleApi api = context.read<IleApi>();
      final Map<String, dynamic>? user = await api.getCurrentUser();
      final bool allowed = UserRole.canAccessHostWallet(user?['role']);
      if (!mounted) return;
      if (!allowed) {
        setState(() {
          _isHost = false;
          _wallet = null;
          _loading = false;
          _error = null;
        });
        return;
      }
      final List<dynamic> results = await Future.wait(<Future<dynamic>>[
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
      // Prefer Finance wallet history; fall back to /api/host/payouts ledger.
      if (walletHistory.isEmpty && payouts.isNotEmpty) {
        wallet['history'] = payouts
            .map(
              (Map<String, dynamic> p) => <String, dynamic>{
                ...p,
                'displayStatus': HostMessages.payoutStatusLabel(
                  p['status']?.toString() ?? '',
                ),
                'accountNumberMasked':
                    p['accountNumberMasked'] ?? p['accountNumber'],
              },
            )
            .toList();
      }
      setState(() {
        _isHost = true;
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

  Future<void> _withdraw() async {
    final Map<String, dynamic>? balances =
        _wallet?['balances'] as Map<String, dynamic>?;
    final int available = (balances?['available'] as num?)?.toInt() ?? 0;
    if (available <= 0) return;
    final String raw = _amountCtrl.text.trim().replaceAll(',', '');
    final int requested = raw.isEmpty ? available : int.tryParse(raw) ?? -1;
    if (requested <= 0) {
      setState(() => _notice = 'Enter a positive naira amount.');
      return;
    }
    if (requested > available) {
      setState(() => _notice = 'That amount is above the available balance.');
      return;
    }
    setState(() {
      _withdrawing = true;
      _notice = null;
    });
    try {
      final Map<String, dynamic> result =
          await context.read<IleApi>().requestHostWithdrawal(
                amountNaira: requested,
              );
      if (!mounted) return;
      setState(() {
        _notice = (result['message'] as String?) ?? 'Withdrawal submitted.';
      });
      await _load();
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() => _notice = err.message);
    } catch (err) {
      if (!mounted) return;
      setState(() => _notice = err.toString());
    } finally {
      if (mounted) setState(() => _withdrawing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final Map<String, dynamic>? balances =
        _wallet?['balances'] as Map<String, dynamic>?;
    final Map<String, dynamic>? bank =
        _wallet?['bank'] as Map<String, dynamic>?;
    final List<dynamic> history =
        (_wallet?['history'] as List<dynamic>?) ?? <dynamic>[];

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: HostChromeAppBar(
        title: 'Wallet',
        showBack: !widget.embedded,
        actions: <Widget>[
          IconButton(
            tooltip: _balancesVisible ? 'Hide balances' : 'Show balances',
            onPressed: () =>
                setState(() => _balancesVisible = !_balancesVisible),
            icon: Icon(
              _balancesVisible
                  ? Icons.visibility_outlined
                  : Icons.visibility_off_outlined,
            ),
          ),
        ],
      ), 
      body: _loading
          ? const Center(child: IleLoadingIndicator())
          : !_isHost
              ? const IleEmptyState(
                  title: 'Wallet unavailable',
                  message:
                      'Wallet and withdrawals are only available for verified host accounts.',
                  icon: Icons.account_balance_wallet_outlined,
                )
              : _error != null
              ? IleErrorState(title: 'Could not load wallet', message: _error!, onRetry: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
                    children: [
                      Text(
                        'Balances come from your payout records. Guest payments and host amounts are calculated on the server — held funds are not withdrawable yet.',
                        style: AppTypography.supporting,
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      Text(
                        (_wallet?['payoutMode']?.toString() == 'AUTOMATIC')
                            ? 'Payout mode: Automatic — eligible host earnings may transfer after verified guest payment when your bank is verified.'
                            : 'Payout mode: Manual — earnings stay held until settlement and disbursement. Held amounts are not ready to withdraw.',
                        style: AppTypography.caption,
                      ),
                      const SizedBox(height: AppSpacing.lg),
                      _BalanceTile(
                        label: 'Wallet balance',
                        hint: 'Held + available + in progress + paid',
                        display: _maskAmount(
                          (balances?['totalEarnings'] as num?)?.toInt() ??
                              ((balances?['pending'] as num?)?.toInt() ?? 0) +
                                  ((balances?['available'] as num?)?.toInt() ??
                                      0) +
                                  ((balances?['processing'] as num?)?.toInt() ??
                                      0) +
                                  ((balances?['paid'] as num?)?.toInt() ?? 0),
                        ),
                      ),
                      _BalanceTile(
                        label: 'Pending / held',
                        hint: (_wallet?['labels']
                                    as Map<String, dynamic>?)?['pending']
                                ?.toString() ??
                            HostMessages.pendingHeld,
                        display: _maskAmount(
                          (balances?['pending'] as num?)?.toInt() ?? 0,
                        ),
                      ),
                      _BalanceTile(
                        label: 'Available',
                        hint: (_wallet?['labels']
                                    as Map<String, dynamic>?)?['available']
                                ?.toString() ??
                            HostMessages.readyToWithdraw,
                        display: _maskAmount(
                          (balances?['available'] as num?)?.toInt() ?? 0,
                        ),
                      ),
                      _BalanceTile(
                        label: 'Processing',
                        hint: (_wallet?['labels']
                                    as Map<String, dynamic>?)?['processing']
                                ?.toString() ??
                            HostMessages.transferring,
                        display: _maskAmount(
                          (balances?['processing'] as num?)?.toInt() ?? 0,
                        ),
                      ),
                      _BalanceTile(
                        label: 'Paid (success)',
                        hint: (_wallet?['labels']
                                    as Map<String, dynamic>?)?['paid']
                                ?.toString() ??
                            HostMessages.paidToBank,
                        display: _maskAmount(
                          (balances?['paid'] as num?)?.toInt() ?? 0,
                        ),
                      ),
                      _CountTile(
                        label: 'Failed withdrawals',
                        hint: 'Attempts that did not complete. Restored funds are in Available.',
                        count: (balances?['failedWithdrawalCount'] as num?)?.toInt() ??
                            (balances?['failedWithdrawals'] as num?)?.toInt() ??
                            0,
                      ),
                      const SizedBox(height: AppSpacing.md),
                      if (bank?['verified'] == true)
                        Text(
                          'Bank: ${bank?['bankName'] ?? ''} ${bank?['accountNumberMasked'] ?? ''}',
                          style: AppTypography.caption,
                        )
                      else ...[
                        Text(
                          'Add a verified bank account before withdrawing.',
                          style: AppTypography.caption.copyWith(
                            color: AppColors.criticalText,
                          ),
                        ),
                        TextButton(
                          onPressed: () => context.push(AppRoutes.hostBank),
                          child: const Text('Set payout bank'),
                        ),
                      ],
                      if (_notice != null) ...[
                        const SizedBox(height: 8),
                        Text(_notice!, style: AppTypography.caption),
                      ],
                      const SizedBox(height: AppSpacing.lg),
                      TextField(
                        controller: _amountCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'Amount to withdraw (NGN)',
                          hintText: 'Leave blank to withdraw all available',
                        ),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      IleButton(
                        label: 'Withdraw',
                        onPressed:
                            ((balances?['available'] as num?)?.toInt() ?? 0) > 0
                                ? (_withdrawing ? null : _withdraw)
                                : null,
                        isLoading: _withdrawing,
                        isExpanded: true,
                      ),
                      const SizedBox(height: AppSpacing.xl),
                      Text('History', style: AppTypography.sectionHeading),
                      const SizedBox(height: AppSpacing.sm),
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: _filters.map((String f) {
                            final bool selected = _historyFilter == f;
                            return Padding(
                              padding: const EdgeInsets.only(right: 8),
                              child: FilterChip(
                                label: Text(f),
                                selected: selected,
                                onSelected: (_) =>
                                    setState(() => _historyFilter = f),
                              ),
                            );
                          }).toList(),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      if (history.isEmpty)
                        Text(
                          'No wallet activity yet.',
                          style: AppTypography.supporting,
                        )
                      else if (_filteredHistory(history).isEmpty)
                        Text(
                          'No $_historyFilter activity.',
                          style: AppTypography.supporting,
                        )
                      else
                        ..._filteredHistory(history).take(40).map(
                          (Map<String, dynamic> item) {
                            final String when = item['createdAt']?.toString() ??
                                item['disbursedAt']?.toString() ??
                                '';
                            final String desc =
                                item['propertyName']?.toString() ??
                                    item['displayStatus']?.toString() ??
                                    HostMessages.payoutStatusLabel(
                                      item['status']?.toString() ?? '',
                                    );
                            return ListTile(
                              contentPadding: EdgeInsets.zero,
                              title: Text(desc, style: AppTypography.bodyMedium),
                              subtitle: Text(
                                [
                                  item['displayStatus']?.toString() ??
                                      item['status']?.toString() ??
                                      '',
                                  if ((item['bookingRef'] ?? item['bookingId']) !=
                                      null)
                                    '${item['bookingRef'] ?? item['bookingId']}',
                                  if (when.isNotEmpty) when,
                                ].where((String s) => s.isNotEmpty).join(' · '),
                                style: AppTypography.caption,
                              ),
                              trailing: Text(
                                _maskAmount(
                                  (item['amount'] as num?)?.toInt() ?? 0,
                                ),
                                style: AppTypography.bodyMedium,
                              ),
                            );
                          },
                        ),
                    ],
                  ),
                ),
    );
  }
}

class _CountTile extends StatelessWidget {
  const _CountTile({
    required this.label,
    required this.hint,
    required this.count,
  });

  final String label;
  final String hint;
  final int count;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.md),
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.lg),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppColors.border),
        ),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(label, style: AppTypography.bodyMedium),
                  Text(hint, style: AppTypography.caption),
                ],
              ),
            ),
            Text(
              count == 1 ? '1 attempt' : '$count attempts',
              style: AppTypography.sectionHeading,
            ),
          ],
        ),
      ),
    );
  }
}

class _BalanceTile extends StatelessWidget {
  const _BalanceTile({
    required this.label,
    required this.hint,
    required this.display,
  });

  final String label;
  final String hint;
  final String display;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.md),
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.lg),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppColors.border),
        ),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(label, style: AppTypography.bodyMedium),
                  Text(hint, style: AppTypography.caption),
                ],
              ),
            ),
            Text(
              display,
              style: AppTypography.sectionHeading,
            ),
          ],
        ),
      ),
    );
  }
}
