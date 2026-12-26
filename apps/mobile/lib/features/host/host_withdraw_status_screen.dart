import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/constants/app_routes.dart';
import '../../core/utils/formatters.dart';
import '../../shared/widgets/ile_button.dart';
import 'host_chrome.dart';
import 'host_nav.dart';

class HostWithdrawStatusScreen extends StatelessWidget {
  const HostWithdrawStatusScreen({
    super.key,
    required this.result,
    required this.amount,
  });

  final Map<String, dynamic> result;
  final int amount;

  _WithdrawOutcome _determineOutcome() {
    final String status =
        (result['status']?.toString() ?? '').toUpperCase();
    final String transfer =
        (result['transferStatus']?.toString() ?? '').toUpperCase();
    final String payoutStatus =
        ((result['payout'] as Map?)?['status']?.toString() ?? '').toUpperCase();

    final String combined = '$status $transfer $payoutStatus';

    if (combined.contains('FAILED') ||
        combined.contains('REVERSED') ||
        combined.contains('FAILED_DO_NOT_RETRY')) {
      return _WithdrawOutcome.failed;
    }
    if (combined.contains('SUCCESS') ||
        combined.contains('PAID') ||
        combined.contains('DISBURSED')) {
      return _WithdrawOutcome.success;
    }
    // Default conservative: processing
    return _WithdrawOutcome.processing;
  }

  @override
  Widget build(BuildContext context) {
    final _WithdrawOutcome outcome = _determineOutcome();

    final String title;
    final String message;
    final HostStatusTone tone;

    switch (outcome) {
      case _WithdrawOutcome.success:
        title = 'Withdrawal Successful';
        message =
            'Your withdrawal of ₦${IleFormatters.formatInteger(amount)} has been sent to your bank account.';
        tone = HostStatusTone.success;
      case _WithdrawOutcome.failed:
        title = 'Withdrawal Failed';
        message =
            'Your withdrawal could not be completed. Any deducted funds will be restored to your available balance.';
        tone = HostStatusTone.critical;
      case _WithdrawOutcome.processing:
        title = 'Withdrawal Processing';
        message =
            'Your withdrawal of ₦${IleFormatters.formatInteger(amount)} is being processed. This may take a few minutes.';
        tone = HostStatusTone.warning;
    }

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: const HostChromeAppBar(
        title: 'Withdrawal Status',
        showBack: false,
        showNotifications: false,
        showProfile: false,
      ),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
        children: <Widget>[
          const SizedBox(height: AppSpacing.xl),
          // Status icon
          Center(
            child: Container(
              width: 72,
              height: 72,
              decoration: BoxDecoration(
                color: _statusBg(outcome),
                shape: BoxShape.circle,
              ),
              child: Icon(
                _statusIcon(outcome),
                color: _statusFg(outcome),
                size: 36,
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          Center(
            child: Text(
              title,
              style: AppTypography.sectionHeading,
              textAlign: TextAlign.center,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Center(
            child: Text(
              '₦${IleFormatters.formatInteger(amount)}',
              style: const TextStyle(
                fontFamily: 'Plus Jakarta Sans',
                fontWeight: FontWeight.w700,
                fontSize: 28,
                color: AppColors.foreground,
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          Center(
            child: HostStatusChip(label: title, tone: tone),
          ),
          const SizedBox(height: AppSpacing.lg),
          Text(
            message,
            style: AppTypography.supporting,
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: AppSpacing.xxl),
          IleButton(
            label: 'View Withdrawal History',
            onPressed: () => context.push(AppRoutes.hostEarningsHistory),
            variant: IleButtonVariant.secondary,
            isExpanded: true,
          ),
          const SizedBox(height: AppSpacing.sm),
          IleButton(
            label: 'Back to Earnings',
            onPressed: () {
              HostNavController.to(HostTab.earnings);
              context.go(AppRoutes.hostDashboard);
            },
            isExpanded: true,
          ),
        ],
      ),
    );
  }

  Color _statusBg(_WithdrawOutcome outcome) {
    switch (outcome) {
      case _WithdrawOutcome.success:
        return AppColors.successBg;
      case _WithdrawOutcome.failed:
        return AppColors.criticalBg;
      case _WithdrawOutcome.processing:
        return AppColors.warningBg;
    }
  }

  Color _statusFg(_WithdrawOutcome outcome) {
    switch (outcome) {
      case _WithdrawOutcome.success:
        return AppColors.successText;
      case _WithdrawOutcome.failed:
        return AppColors.criticalText;
      case _WithdrawOutcome.processing:
        return AppColors.warningText;
    }
  }

  IconData _statusIcon(_WithdrawOutcome outcome) {
    switch (outcome) {
      case _WithdrawOutcome.success:
        return Icons.check_circle_outline;
      case _WithdrawOutcome.failed:
        return Icons.cancel_outlined;
      case _WithdrawOutcome.processing:
        return Icons.hourglass_empty_outlined;
    }
  }
}

enum _WithdrawOutcome { processing, success, failed }
