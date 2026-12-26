import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../app/app_typography.dart';
import '../../core/constants/app_assets.dart';
import '../../core/state/session_store.dart';

/// Branded Afro-Luxe splash screen shown during initial session restoration.
///
/// Prevents blank screens and flashing unauthenticated layouts on app startup.
class AppSplashScreen extends StatefulWidget {
  const AppSplashScreen({super.key});

  @override
  State<AppSplashScreen> createState() => _AppSplashScreenState();
}

class _AppSplashScreenState extends State<AppSplashScreen> {
  @override
  Widget build(BuildContext context) {
    const Color deepEmerald = Color(0xFF0B5D45);
    const Color champagneGold = Color(0xFFD4AF37);

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: deepEmerald,
        body: SafeArea(
          child: Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const Spacer(),
                // Ilé Brand Mark & Wordmark
                ClipRRect(
                  borderRadius: BorderRadius.circular(24),
                  child: Image.asset(
                    AppAssets.brandLogo,
                    width: 88,
                    height: 88,
                    fit: BoxFit.contain,
                    errorBuilder: (_, _, _) => const SizedBox.shrink(),
                  ),
                ),
                const SizedBox(height: 16),
                const Text(
                  'Ilé',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 48,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -1.2,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'YOUR HOME AWAY FROM HOME',
                  style: AppTypography.microLabel.copyWith(
                    color: champagneGold,
                    letterSpacing: 2.8,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const Spacer(),
                // Polished loading indicator
                const SizedBox(
                  width: 26,
                  height: 26,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.4,
                    valueColor: AlwaysStoppedAnimation<Color>(champagneGold),
                  ),
                ),
                const SizedBox(height: 18),
                Consumer<SessionStore>(
                  builder: (context, session, _) {
                    return Text(
                      session.isRestoringSession
                          ? 'Preparing your stay...'
                          : 'Stay. Relax. Belong.',
                      style: AppTypography.caption.copyWith(
                        color: Colors.white.withValues(alpha: 0.72),
                        fontSize: 12.5,
                      ),
                    );
                  },
                ),
                const SizedBox(height: 48),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
