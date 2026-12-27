import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../app/app_colors.dart';
import '../../../app/app_spacing.dart';
import '../../../app/app_typography.dart';
import '../../../core/push/push_messaging_service.dart';

const String _prefsPromptedKey = 'ile_notification_permission_prompted';

/// First-use soft opt-in bottom sheet for Ilé Host notifications.
/// Explains the value of booking alerts before requesting system permission,
/// preventing abrupt OS dialogs and respecting user choice.
class NotificationPermissionSheet extends StatelessWidget {
  const NotificationPermissionSheet({super.key});

  /// Check whether the soft permission prompt has already been shown.
  static Future<bool> shouldPrompt() async {
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_prefsPromptedKey) != true;
  }

  /// Mark the prompt as completed so it is never shown again.
  static Future<void> markPrompted() async {
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_prefsPromptedKey, true);
  }

  /// Safely present the bottom sheet if not previously shown.
  static Future<void> showIfFirstTime(BuildContext context) async {
    final bool should = await shouldPrompt();
    if (!should || !context.mounted) return;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => const NotificationPermissionSheet(),
    ).whenComplete(() => markPrompted());
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.screenHorizontal,
        AppSpacing.lg,
        AppSpacing.screenHorizontal,
        MediaQuery.paddingOf(context).bottom + AppSpacing.lg,
      ),
      decoration: const BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: <Widget>[
          // Drag handle
          Container(
            width: 40,
            height: 4,
            decoration: BoxDecoration(
              color: AppColors.border,
              borderRadius: BorderRadius.circular(999),
            ),
          ),
          const SizedBox(height: AppSpacing.lg),

          // Icon
          Container(
            width: 56,
            height: 56,
            decoration: const BoxDecoration(
              color: AppColors.emeraldLight,
              shape: BoxShape.circle,
            ),
            child: const Icon(
              Icons.notifications_active_rounded,
              color: AppColors.emerald,
              size: 28,
            ),
          ),
          const SizedBox(height: AppSpacing.md),

          // Title
          Text(
            'Stay updated on your bookings',
            style: AppTypography.screenTitle.copyWith(
              fontSize: 20,
              fontWeight: FontWeight.w700,
            ),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: AppSpacing.xs),

          // Body explanation
          Text(
            'Receive alerts when guests request to book your properties, and stay informed about important booking updates. Audible booking alerts can be controlled through notification settings.',
            style: AppTypography.bodyMedium.copyWith(
              color: AppColors.foregroundSecondary,
              height: 1.45,
            ),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: AppSpacing.xl),

          // Enable Button
          SizedBox(
            width: double.infinity,
            height: 48,
            child: MouseRegion(
              cursor: SystemMouseCursors.click,
              child: ElevatedButton(
                onPressed: () async {
                  await markPrompted();
                  if (!context.mounted) return;
                  Navigator.of(context).pop();

                  final PushMessagingService push =
                      context.read<PushMessagingService>();
                  final PushEnableResult result =
                      await push.enableAfterUserAction();

                  if (!context.mounted) return;
                  final String message = switch (result) {
                    PushEnableResult.enabled =>
                      'Booking notifications are now active.',
                    PushEnableResult.denied =>
                      'Notifications denied. You can enable them later in device settings.',
                    PushEnableResult.unavailable =>
                      'Push service unavailable in this environment.',
                    PushEnableResult.noToken =>
                      'Unable to register device token at this time.',
                    PushEnableResult.failed =>
                      'Failed to enable notifications.',
                  };

                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(message),
                      behavior: SnackBarBehavior.floating,
                    ),
                  );
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.buttonPrimary,
                  foregroundColor: AppColors.onDark,
                  elevation: 0,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                child: const Text(
                  'Enable notifications',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                ),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.xs),

          // Maybe Later Button
          SizedBox(
            width: double.infinity,
            height: 44,
            child: MouseRegion(
              cursor: SystemMouseCursors.click,
              child: TextButton(
                onPressed: () async {
                  await markPrompted();
                  if (context.mounted) {
                    Navigator.of(context).pop();
                  }
                },
                child: Text(
                  'Maybe later',
                  style: AppTypography.bodyMedium.copyWith(
                    color: AppColors.foregroundSecondary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
