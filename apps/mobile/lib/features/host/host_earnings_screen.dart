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
import '../../shared/widgets/editorial_chrome.dart';
import '../../shared/widgets/ile_button.dart';
import '../../shared/widgets/ile_empty_state.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import 'host_chrome.dart';

/// Central Earnings page — wallet balance, financial summary, payment history,
/// payout account. This is the shell Earnings tab (embedded = true).
class HostEarningsScreen extends StatefulWidget {
  const HostEarningsScreen({super.key, this.embedded = false});

  /// When true the screen is hosted inside the host shell IndexedStack.
  final bool embedded;

  @override
  State<HostEarningsScreen> createState() => _HostEarningsScreenState();
}

class _HostEarningsScreenState extends State<HostEarningsScreen> {
  bool _loading = true;
  bool _balancesVisible = true;
  bool _isHost = false;
  String? _error;
  Map<String, dynamic>? _wallet;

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
      final Map<String, dynamic>? user = await api.getCurrentUser();
      final bool allowed = UserRole.canAccessHostWallet(user?['role']);
      if (!mounted) return;
      if (!allowed) {
        setState(() {
          _isHost = false;
          _loading = false;
        });
        return;
      }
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

  String _fmt(int amount) => '₦${IleFormatters.formatInteger(amount)}';

  String _fmtWalletBalance(int amount) {
    if (!_balancesVisible) return '₦••••';
    return '₦${IleFormatters.formatInteger(amount)}';
  }

  static String _maskAccountNumber(String? raw) {
    if (raw == null || raw.isEmpty) return '••••';
    if (raw.contains('*') || raw.contains('•')) return raw;
    if (raw.length >= 4) return '••••${raw.substring(raw.length - 4)}';
    return raw;
  }

  bool _isWithdrawalItem(Map<String, dynamic> item) {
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

  @override
  Widget build(BuildContext context) {
    final Map<String, dynamic>? balances =
        _wallet?['balances'] as Map<String, dynamic>?;
    final Map<String, dynamic>? bank =
        _wallet?['bank'] as Map<String, dynamic>?;
    final List<dynamic> history =
        (_wallet?['history'] as List<dynamic>?) ?? <dynamic>[];

    final int totalEarnings =
        (balances?['totalEarnings'] as num?)?.toInt() ??
            ((balances?['pending'] as num?)?.toInt() ?? 0) +
                ((balances?['available'] as num?)?.toInt() ?? 0) +
                ((balances?['processing'] as num?)?.toInt() ?? 0) +
                ((balances?['paid'] as num?)?.toInt() ?? 0);
    final int available = (balances?['available'] as num?)?.toInt() ?? 0;
    final int pending = (balances?['pending'] as num?)?.toInt() ?? 0;
    final int paid = (balances?['paid'] as num?)?.toInt() ?? 0;

    final PreferredSizeWidget appBar = HostChromeAppBar(
      title: 'Earnings',
      showBack: !widget.embedded,
      actions: <Widget>[
        HostChromeActionButton(
          tooltip:
              _balancesVisible ? 'Hide wallet balance' : 'Show wallet balance',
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
    );

    if (_loading) {
      return Scaffold(
        backgroundColor: AppColors.background,
        appBar: appBar,
        body: const Center(child: IleLoadingIndicator()),
      );
    }

    if (!_isHost) {
      return Scaffold(
        backgroundColor: AppColors.background,
        appBar: appBar,
        body: const IleEmptyState(
          title: HostMessages.walletUnavailableTitle,
          message: HostMessages.walletUnavailableBody,
          icon: Icons.account_balance_wallet_outlined,
        ),
      );
    }

    if (_error != null) {
      return Scaffold(
        backgroundColor: AppColors.background,
        appBar: appBar,
        body: IleErrorState(
          title: 'Could not load earnings',
          message: _error!,
          onRetry: _load,
        ),
      );
    }

    final List<dynamic> recentHistory = history.take(5).toList();

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: appBar,
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: EdgeInsets.fromLTRB(
            AppSpacing.screenHorizontal,
            AppSpacing.md,
            AppSpacing.screenHorizontal,
            widget.embedded
                ? EditorialLayout.dockClearance(context) + 24
                : AppSpacing.xxl,
          ),
          children: <Widget>[
            // ── Wallet Balance Card ─────────────────────────────────────
            Container(
              padding: const EdgeInsets.all(AppSpacing.xl),
              decoration: BoxDecoration(
                color: AppColors.charcoal,
                borderRadius: BorderRadius.circular(20),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    'Wallet balance',
                    style: AppTypography.caption.copyWith(
                      color: AppColors.onDarkMuted,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                    _fmtWalletBalance(totalEarnings),
                    style: const TextStyle(
                      fontFamily: 'Plus Jakarta Sans',
                      fontWeight: FontWeight.w700,
                      fontSize: 32,
                      height: 1.1,
                      letterSpacing: -0.5,
                      color: AppColors.onDark,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                    'Available to withdraw: ${_fmtWalletBalance(available)}',
                    style: AppTypography.caption.copyWith(
                      color: AppColors.onDarkMuted,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  SizedBox(
                    width: double.infinity,
                    height: 44,
                    child: ElevatedButton.icon(
                      onPressed: () {
                        if (available > 0) {
                          context.push(
                            AppRoutes.hostWithdraw,
                            extra: <String, dynamic>{
                              'available': available,
                              'bank': bank,
                            },
                          );
                        } else {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text('No funds available to withdraw yet. Earnings become available once guests complete check-in.'),
                              behavior: SnackBarBehavior.floating,
                            ),
                          );
                        }
                      },
                      icon: const Icon(Icons.arrow_upward_rounded, size: 18),
                      label: const Text(
                        'Withdraw',
                        style: TextStyle(
                          fontFamily: 'Plus Jakarta Sans',
                          fontWeight: FontWeight.w700,
                          fontSize: 14,
                        ),
                      ),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: available > 0
                            ? const Color(0xFFD4AF37) // Ilé Gold accent
                            : Colors.white.withValues(alpha: 0.18),
                        foregroundColor: available > 0
                            ? const Color(0xFF1A1A1A)
                            : AppColors.onDark,
                        elevation: available > 0 ? 2 : 0,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(10),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: AppSpacing.lg),

            // ── Financial Summary ───────────────────────────────────────
            Row(
              children: <Widget>[
                Expanded(
                  child: _SummaryCard(
                    label: 'Total earnings',
                    value: _fmtWalletBalance(totalEarnings),
                  ),
                ),
                const SizedBox(width: AppSpacing.xs),
                Expanded(
                  child: _SummaryCard(
                    label: 'Pending',
                    value: _fmtWalletBalance(pending),
                  ),
                ),
                const SizedBox(width: AppSpacing.xs),
                Expanded(
                  child: _SummaryCard(
                    label: 'Withdrawn',
                    value: _fmtWalletBalance(paid),
                  ),
                ),
              ],
            ),

            const SizedBox(height: AppSpacing.xl),

            // ── Payment History ─────────────────────────────────────────
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: <Widget>[
                Text('Payment History', style: AppTypography.screenTitle),
                TextButton(
                  onPressed: () =>
                      context.push(AppRoutes.hostEarningsHistory, extra: _wallet),
                  child: Text(
                    'See all →',
                    style: AppTypography.caption.copyWith(
                      color: AppColors.emerald,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.sm),

            if (history.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: AppSpacing.lg),
                child: Text(
                  'No payment activity yet.',
                  style: AppTypography.supporting,
                ),
              )
            else
              Container(
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: AppColors.border),
                ),
                child: Column(
                  children: <Widget>[
                    ...recentHistory.asMap().entries.map(
                      (MapEntry<int, dynamic> entry) {
                        final int idx = entry.key;
                        final Map<String, dynamic> item =
                            Map<String, dynamic>.from(entry.value as Map);
                        final bool isWithdrawal = _isWithdrawalItem(item);
                        final int amount =
                            (item['amount'] as num?)?.toInt() ?? 0;
                        final String when =
                            item['createdAt']?.toString() ??
                                item['disbursedAt']?.toString() ??
                                '';
                        final String desc = isWithdrawal
                            ? (item['bankName']?.toString() ??
                                item['displayStatus']?.toString() ??
                                'Withdrawal')
                            : (item['propertyName']?.toString() ??
                                item['displayStatus']?.toString() ??
                                HostMessages.payoutStatusLabel(
                                  item['status']?.toString() ?? '',
                                ));
                        final String sub = isWithdrawal
                            ? _maskAccountNumber(
                                item['accountNumberMasked']?.toString() ??
                                    item['accountNumber']?.toString(),
                              )
                            : (when.isNotEmpty
                                ? _shortDate(when)
                                : '');

                        return Column(
                          children: <Widget>[
                            if (idx > 0)
                              Divider(
                                height: 1,
                                thickness: 1,
                                color: AppColors.borderSubtle,
                                indent: AppSpacing.md,
                                endIndent: AppSpacing.md,
                              ),
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: AppSpacing.md,
                                vertical: AppSpacing.sm,
                              ),
                              child: Row(
                                children: <Widget>[
                                  Container(
                                    width: 36,
                                    height: 36,
                                    decoration: BoxDecoration(
                                      color: isWithdrawal
                                          ? AppColors.surfaceMuted
                                          : AppColors.emeraldLight,
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Icon(
                                      isWithdrawal
                                          ? Icons.arrow_upward_rounded
                                          : Icons.arrow_downward_rounded,
                                      size: 18,
                                      color: isWithdrawal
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
                                        if (sub.isNotEmpty)
                                          Text(
                                            sub,
                                            style: AppTypography.caption,
                                          ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(width: AppSpacing.sm),
                                  Text(
                                    '${isWithdrawal ? '−' : '+'}${_fmt(amount)}',
                                    style: AppTypography.bodyMedium.copyWith(
                                      color: isWithdrawal
                                          ? AppColors.foreground
                                          : AppColors.emerald,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        );
                      },
                    ),
                  ],
                ),
              ),

            const SizedBox(height: AppSpacing.xl),

            // ── Payout Account ──────────────────────────────────────────
            Text('Payout Account', style: AppTypography.screenTitle),
            const SizedBox(height: AppSpacing.sm),

            if (bank == null || bank['bankName'] == null)
              Container(
                padding: const EdgeInsets.all(AppSpacing.lg),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: AppColors.border),
                ),
                child: Column(
                  children: <Widget>[
                    Text(
                      'No payout account added.',
                      style: AppTypography.supporting,
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    IleButton(
                      label: 'Add Account',
                      onPressed: () async {
                        await context.push(AppRoutes.hostBank);
                        if (mounted) _load();
                      },
                      variant: IleButtonVariant.secondary,
                    ),
                  ],
                ),
              )
            else
              Container(
                padding: const EdgeInsets.all(AppSpacing.lg),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: AppColors.border),
                ),
                child: Row(
                  children: <Widget>[
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: AppColors.accentSurface,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: const Icon(
                        Icons.account_balance_outlined,
                        size: 20,
                        color: AppColors.emerald,
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(
                            bank['bankName']?.toString() ?? '',
                            style: AppTypography.bodyMedium,
                          ),
                          Text(
                            bank['accountName']?.toString() ?? '',
                            style: AppTypography.caption,
                          ),
                          Text(
                            _maskAccountNumber(
                              bank['accountNumberMasked']?.toString() ??
                                  bank['accountNumber']?.toString(),
                            ),
                            style: AppTypography.caption,
                          ),
                        ],
                      ),
                    ),
                    TextButton(
                      onPressed: () async {
                        await context.push(AppRoutes.hostBank);
                        if (mounted) _load();
                      },
                      child: Text(
                        'Change',
                        style: AppTypography.caption.copyWith(
                          color: AppColors.emerald,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
              ),

            const SizedBox(height: AppSpacing.xxxl),
          ],
        ),
      ),
    );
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
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: AppSpacing.md,
      ),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(
            label,
            style: AppTypography.caption,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: const TextStyle(
              fontFamily: 'Plus Jakarta Sans',
              fontWeight: FontWeight.w700,
              fontSize: 14,
              height: 1.2,
              color: AppColors.foreground,
            ),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ],
      ),
    );
  }
}
