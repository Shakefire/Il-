import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/constants/app_routes.dart';
import '../../core/utils/formatters.dart';
import '../../shared/widgets/ile_button.dart';
import 'host_chrome.dart';

class HostWithdrawScreen extends StatefulWidget {
  const HostWithdrawScreen({
    super.key,
    required this.available,
    this.bank,
  });

  final int available;
  final Map<String, dynamic>? bank;

  @override
  State<HostWithdrawScreen> createState() => _HostWithdrawScreenState();
}

class _HostWithdrawScreenState extends State<HostWithdrawScreen> {
  late final TextEditingController _amountCtrl;
  String? _amountError;

  @override
  void initState() {
    super.initState();
    _amountCtrl = TextEditingController(
      text: widget.available > 0 ? widget.available.toString() : '',
    );
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    super.dispose();
  }

  void _continue() {
    final String raw = _amountCtrl.text.trim().replaceAll(',', '');
    final int? requested = int.tryParse(raw);
    if (requested == null || requested <= 0) {
      setState(() => _amountError = 'Enter a positive amount.');
      return;
    }
    if (requested > widget.available) {
      setState(
        () => _amountError =
            'Amount exceeds available balance of ₦${IleFormatters.formatInteger(widget.available)}.',
      );
      return;
    }
    setState(() => _amountError = null);

    context.push(
      AppRoutes.hostWithdrawConfirm,
      extra: <String, dynamic>{
        'amount': requested,
        'bank': widget.bank ?? <String, dynamic>{},
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final Map<String, dynamic>? bank = widget.bank;
    final bool hasBank = bank != null &&
        (bank['bankName'] != null || bank['accountName'] != null);
    final String bankName = bank?['bankName']?.toString() ?? '';
    final String masked = bank?['accountNumberMasked']?.toString() ??
        _maskNumber(bank?['accountNumber']?.toString() ?? '');

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: const HostChromeAppBar(
        title: 'Withdraw',
        showBack: true,
        showProfile: false,
      ),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
        children: <Widget>[
          // Available balance banner
          Container(
            padding: const EdgeInsets.all(AppSpacing.md),
            decoration: BoxDecoration(
              color: AppColors.successBg,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.successBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  'Available to withdraw',
                  style: AppTypography.caption
                      .copyWith(color: AppColors.successText),
                ),
                const SizedBox(height: 4),
                Text(
                  '₦${IleFormatters.formatInteger(widget.available)}',
                  style: AppTypography.sectionHeading
                      .copyWith(color: AppColors.successText),
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.xl),

          // Amount input
          Text('Amount (₦)', style: AppTypography.bodyMedium),
          const SizedBox(height: AppSpacing.xs),
          TextField(
            controller: _amountCtrl,
            keyboardType: TextInputType.number,
            inputFormatters: <TextInputFormatter>[
              FilteringTextInputFormatter.digitsOnly,
            ],
            decoration: InputDecoration(
              hintText: 'Enter amount',
              errorText: _amountError,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12),
              ),
              prefixText: '₦ ',
            ),
            onChanged: (_) {
              if (_amountError != null) {
                setState(() => _amountError = null);
              }
            },
          ),
          const SizedBox(height: AppSpacing.xl),

          // Payout bank
          Text('Payout Account', style: AppTypography.bodyMedium),
          const SizedBox(height: AppSpacing.xs),
          if (!hasBank) ...<Widget>[
            Container(
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: AppColors.warningBg,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.warningBorder),
              ),
              child: Row(
                children: <Widget>[
                  const Icon(Icons.warning_amber_outlined,
                      color: AppColors.warningText, size: 20),
                  const SizedBox(width: AppSpacing.xs),
                  Expanded(
                    child: Text(
                      'No payout account set. Add one before withdrawing.',
                      style: AppTypography.caption
                          .copyWith(color: AppColors.warningText),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            TextButton(
              onPressed: () => context.push(AppRoutes.hostBank),
              child: const Text('Add Payout Account'),
            ),
          ] else ...<Widget>[
            Container(
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.border),
              ),
              child: Row(
                children: <Widget>[
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(bankName, style: AppTypography.bodyMedium),
                        Text(masked, style: AppTypography.caption),
                      ],
                    ),
                  ),
                  TextButton(
                    onPressed: () => context.push(AppRoutes.hostBank),
                    child: const Text('Change'),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.xxl),

          IleButton(
            label: 'Continue',
            onPressed: hasBank && widget.available > 0 ? _continue : null,
            isExpanded: true,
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
