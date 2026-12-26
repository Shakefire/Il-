import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../app/app_colors.dart';
import '../../app/app_radius.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/constants/app_assets.dart';
import '../../core/constants/app_routes.dart';
import '../../core/constants/app_strings.dart';
import '../../shared/widgets/widgets.dart';

/// Option 1 first-screen auth gate (owner confirmed).
///
/// First screen after splash when unauthenticated:
/// Ilé logo, headline, supporting line, Sign in, Create account, Browse.
class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key});

  void _handleSignIn(BuildContext context) {
    context.push(AppRoutes.login);
  }

  void _handleCreateAccount(BuildContext context) {
    context.push(AppRoutes.register);
  }

  void _handleBrowse(BuildContext context) {
    context.go(AppRoutes.home);
  }

  @override
  Widget build(BuildContext context) {
    final double bottomInset = MediaQuery.paddingOf(context).bottom;
    final double topInset = MediaQuery.paddingOf(context).top;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: AppColors.charcoal,
        body: Stack(
          fit: StackFit.expand,
          children: [
            Image.asset(
              AppAssets.welcomeInterior,
              fit: BoxFit.cover,
              filterQuality: FilterQuality.high,
              errorBuilder: (
                BuildContext context,
                Object error,
                StackTrace? stackTrace,
              ) {
                return const ColoredBox(color: AppColors.charcoal);
              },
            ),
            const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    Color(0x66000000),
                    Color(0x33000000),
                    Color(0x99000000),
                  ],
                  stops: [0, 0.45, 1],
                ),
              ),
            ),
            SafeArea(
              child: Padding(
                padding: EdgeInsets.fromLTRB(
                  AppSpacing.xl,
                  topInset > 0 ? AppSpacing.md : AppSpacing.xl,
                  AppSpacing.xl,
                  AppSpacing.xl + bottomInset,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const SizedBox(height: AppSpacing.lg),
                    Center(
                      child: Semantics(
                        label: 'Ilé logo',
                        image: true,
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(16),
                          child: Image.asset(
                            AppAssets.brandLogo,
                            height: 72,
                            width: 72,
                            fit: BoxFit.contain,
                            filterQuality: FilterQuality.high,
                            errorBuilder: (
                              BuildContext context,
                              Object error,
                              StackTrace? stackTrace,
                            ) {
                              return Text(
                                AppStrings.brandName,
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                  color: AppColors.onDark,
                                  fontSize: 42,
                                  fontWeight: FontWeight.w700,
                                  fontFamily: 'DM Serif Display',
                                  letterSpacing: -0.6,
                                  height: 1.05,
                                ),
                              );
                            },
                          ),
                        ),
                      ),
                    ),
                    const Spacer(flex: 3),
                    Text(
                      AppStrings.welcomeHeadline,
                      textAlign: TextAlign.center,
                      style: AppTypography.Auth.welcomeHeadline.copyWith(
                        color: AppColors.onDark,
                        fontSize: 28,
                        height: 1.2,
                      ),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Text(
                      AppStrings.welcomeSupporting,
                      textAlign: TextAlign.center,
                      style: AppTypography.Auth.welcomeSupporting.copyWith(
                        color: AppColors.onDark.withValues(alpha: 0.92),
                        fontSize: 16,
                        height: 1.45,
                      ),
                    ),
                    const Spacer(flex: 2),
                    IleButton(
                      label: AppStrings.signIn,
                      isExpanded: true,
                      compact: true,
                      borderRadius: AppRadius.pillAll,
                      onPressed: () => _handleSignIn(context),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    IleButton(
                      label: AppStrings.signUp,
                      isExpanded: true,
                      compact: true,
                      variant: IleButtonVariant.secondary,
                      borderRadius: AppRadius.pillAll,
                      onPressed: () => _handleCreateAccount(context),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    TextButton(
                      onPressed: () => _handleBrowse(context),
                      style: TextButton.styleFrom(
                        foregroundColor: AppColors.onDark,
                        minimumSize: const Size(44, 48),
                        tapTargetSize: MaterialTapTargetSize.padded,
                      ),
                      child: Text(
                        AppStrings.browseApartments,
                        style: AppTypography.Auth.guestLink.copyWith(
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                          decoration: TextDecoration.underline,
                          decorationColor:
                              AppColors.onDark.withValues(alpha: 0.7),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
