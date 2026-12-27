import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/constants/app_routes.dart';
import '../../core/utils/formatters.dart';
import '../../shared/widgets/ile_button.dart';
import 'host_chrome.dart';

class HostWithdrawConfirmScreen extends StatefulWidget {
  const HostWithdrawConfirmScreen({
    super.key,
    required this.amount,
    required this.bank,
  });

  final int amount;
  final Map<String, dynamic> bank;

  @override
  State<HostWithdrawConfirmScreen> createState() =>
      _HostWithdrawConfirmScreenState();
}

class _HostWithdrawConfirmScreenState
    extends State<HostWithdrawConfirmScreen> {
  bool _submitting = false;
  String? _error;

  Future<void> _confirm() async {
    if (_submitting) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final Map<String, dynamic> result =
          await context.read<IleApi>().requestHostWithdrawal(
                amountNaira: widget.amount,
              );
      if (!mounted) return;
      context.pushReplacement(
        AppRoutes.hostWithdrawStatus,
        extra: <String, dynamic>{
          'result': result,
          'amount': widget.amount,
        },
      );
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.message;
        _submitting = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'We could not process your withdrawal right now. Please try again.';
        _submitting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final String bankName = widget.bank['bankName']?.toString() ?? '';
    final String accountName = widget.bank['accountName']?.toString() ?? '';
    final String masked = widget.bank['accountNumberMasked']?.toString() ??
        _maskNumber(widget.bank['accountNumber']?.toString() ?? '');

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: const HostChromeAppBar(
        title: 'Confirm Withdrawal',
        showBack: true,
        showProfile: false,
      ),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
        children: <Widget>[
          const SizedBox(height: AppSpacing.md),
          _ConfirmRow(
            label: 'Amount',
            value: '₦${IleFormatters.formatInteger(widget.amount)}',
          ),
          const Divider(height: 24),
          _ConfirmRow(label: 'Bank', value: bankName),
          const Divider(height: 24),
          _ConfirmRow(label: 'Account Number', value: masked),
          const Divider(height: 24),
          if (accountName.isNotEmpty) ...<Widget>[
            _ConfirmRow(label: 'Account Name', value: accountName),
            const Divider(height: 24),
          ],
          const SizedBox(height: AppSpacing.xl),
          if (_error != null) ...<Widget>[
            Container(
              padding: const EdgeInsets.all(AppSpacing.sm),
              decoration: BoxDecoration(
                color: AppColors.criticalBg,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.criticalBorder),
              ),
              child: Text(
                _error!,
                style:
                    AppTypography.caption.copyWith(color: AppColors.criticalText),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          IleButton(
            label: 'Confirm Withdrawal',
            onPressed: _submitting ? null : _confirm,
            isLoading: _submitting,
            isExpanded: true,
          ),
          const SizedBox(height: AppSpacing.sm),
          TextButton(
            onPressed: _submitting ? null : () => context.pop(),
            child: const Text('Cancel'),
          ),
        ],
      ),
    );
  }

  String _maskNumber(String number) {
    if (number.length <= 4) return number;
    return '****${number.substring(number.length - 4)}';
  }
}

class _ConfirmRow extends StatelessWidget {
  const _ConfirmRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: <Widget>[
        Text(label, style: AppTypography.supporting),
        const SizedBox(width: AppSpacing.md),
        Flexible(
          child: Text(
            value,
            style: AppTypography.bodyMedium,
            textAlign: TextAlign.right,
            overflow: TextOverflow.ellipsis,
            maxLines: 2,
          ),
        ),
      ],
    );
  }
}
