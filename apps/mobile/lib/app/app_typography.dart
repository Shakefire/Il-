import 'package:flutter/material.dart';

import 'app_colors.dart';

/// Ilé typography — DM Serif Display (native Regular weight 400 — no synthetic
/// faux-bolding) + Plus Jakarta Sans across UI, forms, and Auth flows.
///
/// Follows the standardized hospitality hierarchy:
/// Display 40 / Secondary Display 32 / Welcome 30 / Section 24 / Page Title 20 /
/// Price 18 / Card Title 17 / Body & Inputs 16 / Button 15 / Supporting 14 /
/// Form Label 13 / Caption, Nav & Legal 12.
abstract final class AppTypography {
  /// High-contrast editorial serif for greetings, page titles, and headings.
  static const String displayFamily = 'DM Serif Display';
  static const String sansFamily = 'Plus Jakarta Sans';
  static const String authFamily = sansFamily;

  static const TextStyle display = TextStyle(
    fontFamily: displayFamily,
    fontWeight: FontWeight.w400,
    fontSize: 40,
    height: 1.12,
    letterSpacing: -0.6,
    color: EditorialColors.ink,
  );

  static const TextStyle displayXl = TextStyle(
    fontFamily: displayFamily,
    fontWeight: FontWeight.w400,
    fontSize: 32,
    height: 1.15,
    letterSpacing: -0.5,
    color: EditorialColors.ink,
  );

  static const TextStyle screenTitle = TextStyle(
    fontFamily: displayFamily,
    fontWeight: FontWeight.w400,
    fontSize: 20,
    height: 1.2,
    letterSpacing: -0.3,
    color: EditorialColors.ink,
  );

  static const TextStyle sectionHeading = TextStyle(
    fontFamily: displayFamily,
    fontWeight: FontWeight.w400,
    fontSize: 24,
    height: 1.2,
    letterSpacing: -0.4,
    color: EditorialColors.ink,
  );

  static const TextStyle greeting = TextStyle(
    fontFamily: displayFamily,
    fontWeight: FontWeight.w400,
    fontSize: 24,
    height: 1.18,
    letterSpacing: -0.4,
    color: EditorialColors.ink,
  );

  static const TextStyle cardTitle = TextStyle(
    fontFamily: sansFamily,
    fontWeight: FontWeight.w600,
    fontSize: 17,
    height: 1.3,
    letterSpacing: -0.17,
    color: EditorialColors.ink,
  );

  static const TextStyle body = TextStyle(
    fontFamily: sansFamily,
    fontWeight: FontWeight.w400,
    fontSize: 16,
    height: 1.5,
    letterSpacing: 0,
    color: AppColors.foreground,
  );

  static const TextStyle bodyMedium = TextStyle(
    fontFamily: sansFamily,
    fontWeight: FontWeight.w500,
    fontSize: 16,
    height: 1.5,
    letterSpacing: 0,
    color: AppColors.foreground,
  );

  static const TextStyle supporting = TextStyle(
    fontFamily: sansFamily,
    fontWeight: FontWeight.w400,
    fontSize: 14,
    height: 1.45,
    letterSpacing: 0,
    color: AppColors.foregroundSecondary,
  );

  static const TextStyle caption = TextStyle(
    fontFamily: sansFamily,
    fontWeight: FontWeight.w400,
    fontSize: 12,
    height: 1.4,
    letterSpacing: 0,
    color: AppColors.foregroundMuted,
  );

  static const TextStyle button = TextStyle(
    fontFamily: sansFamily,
    fontWeight: FontWeight.w600,
    fontSize: 15,
    height: 1.2,
    letterSpacing: 0,
    color: AppColors.onDark,
  );

  static const TextStyle buttonSecondary = TextStyle(
    fontFamily: sansFamily,
    fontWeight: FontWeight.w500,
    fontSize: 15,
    height: 1.2,
    letterSpacing: 0,
    color: AppColors.textMuted,
  );

  static const TextStyle price = TextStyle(
    fontFamily: sansFamily,
    fontWeight: FontWeight.w700,
    fontSize: 18,
    height: 1.2,
    letterSpacing: -0.36,
    color: EditorialColors.brand,
  );

  static const TextStyle microLabel = TextStyle(
    fontFamily: sansFamily,
    fontWeight: FontWeight.w600,
    fontSize: 12,
    height: 1.25,
    letterSpacing: 0.4,
    color: AppColors.foreground,
  );

  static const TextStyle wordmark = TextStyle(
    fontFamily: displayFamily,
    fontWeight: FontWeight.w400,
    fontSize: 28,
    height: 1.1,
    letterSpacing: -0.5,
    color: AppColors.foreground,
  );

  static const TextStyle navLabel = TextStyle(
    fontFamily: sansFamily,
    fontWeight: FontWeight.w500,
    fontSize: 12,
    height: 1.2,
    letterSpacing: 0,
  );

  /// Named auth / onboarding type scale (Plus Jakarta Sans — readable mobile sizes).
  // ignore: constant_identifier_names
  static const AuthTypography Auth = AuthTypography._();

  static TextTheme textTheme = const TextTheme(
    displayLarge: display,
    displayMedium: displayXl,
    displaySmall: screenTitle,
    headlineLarge: sectionHeading,
    headlineMedium: sectionHeading,
    headlineSmall: cardTitle,
    titleLarge: cardTitle,
    titleMedium: bodyMedium,
    titleSmall: supporting,
    bodyLarge: body,
    bodyMedium: body,
    bodySmall: supporting,
    labelLarge: button,
    labelMedium: caption,
    labelSmall: microLabel,
  );
}

/// Auth screen type scale — access via [AppTypography.Auth].
/// Minimum readable size is 12px; form inputs are 16px for comfortable Android typing.
class AuthTypography {
  const AuthTypography._();

  static const String _family = AppTypography.sansFamily;

  final TextStyle welcomeHeadline = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w700,
    fontSize: 30,
    height: 1.2,
    letterSpacing: -0.4,
    color: AppColors.onDark,
  );

  final TextStyle welcomeSupporting = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w400,
    fontSize: 15,
    height: 1.45,
    letterSpacing: 0,
    color: AppColors.onDark,
  );

  final TextStyle overlayHeading = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w700,
    fontSize: 16,
    height: 1.25,
    letterSpacing: -0.2,
    color: AppColors.onDark,
  );

  final TextStyle overlaySupporting = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w400,
    fontSize: 13,
    height: 1.4,
    letterSpacing: 0,
    color: Color(0xF0FFFFFF),
  );

  final TextStyle formLabel = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w500,
    fontSize: 13,
    height: 1.25,
    letterSpacing: 0,
    color: AuthColors.mediumGray,
  );

  final TextStyle input = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w500,
    fontSize: 16,
    height: 1.35,
    letterSpacing: 0,
    color: AuthColors.inputText,
  );

  final TextStyle inputHint = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w400,
    fontSize: 14,
    height: 1.35,
    letterSpacing: 0,
    color: AuthColors.inputHint,
  );

  final TextStyle button = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w600,
    fontSize: 15,
    height: 1.2,
    letterSpacing: 0,
    color: AppColors.onDark,
  );

  final TextStyle forgotPassword = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w600,
    fontSize: 13,
    height: 1.25,
    letterSpacing: 0,
    color: AuthColors.primary,
  );

  final TextStyle orDivider = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w500,
    fontSize: 12,
    height: 1.25,
    letterSpacing: 0.4,
    color: AuthColors.inputHint,
  );

  final TextStyle bottomNav = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w400,
    fontSize: 13,
    height: 1.3,
    letterSpacing: 0,
    color: AuthColors.mediumGray,
  );

  final TextStyle bottomNavLink = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w600,
    fontSize: 13,
    height: 1.3,
    letterSpacing: 0,
    color: AuthColors.primary,
  );

  final TextStyle terms = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w400,
    fontSize: 12,
    height: 1.4,
    letterSpacing: 0,
    color: AuthColors.mediumGray,
  );

  final TextStyle termsLink = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w600,
    fontSize: 12,
    height: 1.4,
    letterSpacing: 0,
    color: AuthColors.primary,
  );

  final TextStyle otpTitle = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w600,
    fontSize: 24,
    height: 1.25,
    letterSpacing: -0.3,
    color: AppColors.foreground,
  );

  final TextStyle otpDescription = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w400,
    fontSize: 14,
    height: 1.45,
    letterSpacing: 0,
    color: AppColors.foregroundSecondary,
  );

  final TextStyle otpDigit = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w600,
    fontSize: 18,
    height: 1.25,
    letterSpacing: 0,
    color: AppColors.foreground,
  );

  final TextStyle otpCountdown = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w400,
    fontSize: 14,
    height: 1.4,
    letterSpacing: 0,
    color: AppColors.foreground,
  );

  final TextStyle otpResend = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w600,
    fontSize: 14,
    height: 1.4,
    letterSpacing: 0,
    color: AuthColors.primary,
    decoration: TextDecoration.underline,
    decorationColor: AuthColors.primary,
  );

  final TextStyle guestLink = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w500,
    fontSize: 14,
    height: 1.4,
    letterSpacing: 0,
    color: AppColors.onDark,
  );

  final TextStyle dialogTitle = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w600,
    fontSize: 18,
    height: 1.3,
    letterSpacing: -0.2,
    color: AppColors.foreground,
  );

  final TextStyle dialogBody = const TextStyle(
    fontFamily: _family,
    fontWeight: FontWeight.w400,
    fontSize: 14,
    height: 1.45,
    letterSpacing: 0,
    color: AppColors.foregroundSecondary,
  );
}
