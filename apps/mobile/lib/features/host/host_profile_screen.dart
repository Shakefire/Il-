import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/constants/app_routes.dart';
import '../../core/push/push_messaging_service.dart';
import '../../core/state/session_store.dart';
import '../../shared/widgets/ile_button.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import 'host_chrome.dart';

class HostProfileScreen extends StatefulWidget {
  const HostProfileScreen({super.key});

  @override
  State<HostProfileScreen> createState() => _HostProfileScreenState();
}

class _HostProfileScreenState extends State<HostProfileScreen> {
  bool _loading = true;
  bool _isLoggingOut = false;
  String? _error;
  Map<String, dynamic>? _profile;
  Map<String, dynamic>? _onboarding;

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
      final List<dynamic> results = await Future.wait(<Future<dynamic>>[
        api.getHostProfile(),
        api.getHostOnboardingStatus(),
      ]);
      if (!mounted) return;
      setState(() {
        _profile = Map<String, dynamic>.from(results[0] as Map);
        _onboarding = Map<String, dynamic>.from(results[1] as Map);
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

  Future<void> _handleLogout() async {
    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Text('Log out of host account?'),
        content: const Text(
          'You will need to sign in again to access your host dashboard, properties, and bookings.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: AppColors.criticalText,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Log out'),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;

    setState(() => _isLoggingOut = true);

    try {
      final PushMessagingService push = context.read<PushMessagingService>();
      final SessionStore session = context.read<SessionStore>();

      try {
        await push.clearOnLogout();
      } catch (_) {
        // Best-effort push token revoke
      }

      await session.logout();

      if (!mounted) return;

      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Logged out of host account'),
          behavior: SnackBarBehavior.floating,
        ),
      );

      context.go(AppRoutes.welcome);
    } catch (_) {
      if (!mounted) return;
      setState(() => _isLoggingOut = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Could not sign out right now. Please try again.'),
          backgroundColor: AppColors.criticalText,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final String status =
        _onboarding?['verificationStatus']?.toString() ?? 'UNKNOWN';
    final bool approved =
        status == 'APPROVED' || _onboarding?['isVerified'] == true;
    final Map<String, dynamic>? user = _profile?['user'] is Map
        ? Map<String, dynamic>.from(_profile!['user'] as Map)
        : _profile;
    final String firstName = user?['firstName']?.toString() ?? '';
    final String lastName = user?['lastName']?.toString() ?? '';
    final String name = '$firstName $lastName'.trim();
    final String email = user?['email']?.toString() ?? '';
    final String initials = (firstName.isNotEmpty ? firstName[0] : '') +
        (lastName.isNotEmpty ? lastName[0] : '');

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: const HostChromeAppBar(
        title: 'Host Profile',
        showBack: true,
        showProfile: false,
      ),
      body: _loading
          ? const Center(child: IleLoadingIndicator())
          : _error != null
              ? IleErrorState(
                  title: 'Could not load host profile',
                  message: _error!,
                  onRetry: _load,
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
                    children: <Widget>[
                      // Host Profile Card
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: AppColors.surface,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: AppColors.border),
                          boxShadow: const <BoxShadow>[
                            BoxShadow(
                              color: Color(0x06000000),
                              blurRadius: 8,
                              offset: Offset(0, 2),
                            ),
                          ],
                        ),
                        child: Row(
                          children: <Widget>[
                            CircleAvatar(
                              radius: 28,
                              backgroundColor: AppColors.emerald,
                              child: Text(
                                initials.isEmpty ? 'H' : initials.toUpperCase(),
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 18,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: <Widget>[
                                  Text(
                                    name.isEmpty ? 'Host Account' : name,
                                    style: AppTypography.sectionHeading.copyWith(
                                      fontWeight: FontWeight.w700,
                                      fontSize: 17,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    email,
                                    style: AppTypography.supporting.copyWith(
                                      color: AppColors.foregroundSecondary,
                                      fontSize: 13,
                                    ),
                                  ),
                                  const SizedBox(height: 6),
                                  HostStatusChip(
                                    label: approved ? 'APPROVED' : status,
                                    kind: HostStatusChipKind.verification,
                                    tone: approved
                                        ? HostStatusTone.success
                                        : HostStatusTone.warning,
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),

                      const SizedBox(height: AppSpacing.md),

                      // Verification Alert if unverified
                      if (!approved) ...<Widget>[
                        Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: const Color(0xFFFFFBEB),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xFFFDE68A)),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              const Row(
                                children: <Widget>[
                                  Icon(
                                    Icons.warning_amber_rounded,
                                    color: Color(0xFFD97706),
                                    size: 18,
                                  ),
                                  SizedBox(width: 8),
                                  Text(
                                    'Verification pending',
                                    style: TextStyle(
                                      fontWeight: FontWeight.w600,
                                      color: Color(0xFF92400E),
                                      fontSize: 13,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              const Text(
                                'Complete identity verification to publish listings and accept bookings.',
                                style: TextStyle(
                                  fontSize: 12,
                                  color: Color(0xFF92400E),
                                ),
                              ),
                              const SizedBox(height: 10),
                              IleButton(
                                label: 'Continue identity verification',
                                onPressed: () =>
                                    context.push(AppRoutes.hostOnboarding),
                                isExpanded: true,
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: AppSpacing.md),
                      ],

                      // Section: Settings & Navigation
                      const Text(
                        'HOST SETTINGS',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: AppColors.foregroundSecondary,
                          letterSpacing: 0.8,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Container(
                        decoration: BoxDecoration(
                          color: AppColors.surface,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: AppColors.border),
                        ),
                        clipBehavior: Clip.antiAlias,
                        child: Material(
                          color: Colors.transparent,
                          child: Column(
                            children: <Widget>[
                              ListTile(
                                leading: Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFEFF6FF),
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: const Icon(
                                    Icons.notifications_outlined,
                                    color: Color(0xFF2563EB),
                                    size: 20,
                                  ),
                                ),
                                title: const Text(
                                  'Notifications & alerts',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w600,
                                    fontSize: 14,
                                  ),
                                ),
                                subtitle: const Text(
                                  'Sound, push, email & SMS channels',
                                  style: TextStyle(fontSize: 12),
                                ),
                                trailing: const Icon(Icons.chevron_right, size: 20),
                                onTap: () =>
                                    context.push(AppRoutes.hostNotifications),
                              ),
                              const Divider(height: 1, indent: 56),
                              ListTile(
                                leading: Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFF0FDF4),
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: const Icon(
                                    Icons.person_outline_rounded,
                                    color: Color(0xFF16A34A),
                                    size: 20,
                                  ),
                                ),
                                title: const Text(
                                  'Account details',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w600,
                                    fontSize: 14,
                                  ),
                                ),
                                subtitle: const Text(
                                  'Personal info and login credentials',
                                  style: TextStyle(fontSize: 12),
                                ),
                                trailing: const Icon(Icons.chevron_right, size: 20),
                                onTap: () => context.push(AppRoutes.editProfile),
                              ),
                              const Divider(height: 1, indent: 56),
                              ListTile(
                                leading: Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFFAF5FF),
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: const Icon(
                                    Icons.storefront_outlined,
                                    color: Color(0xFF9333EA),
                                    size: 20,
                                  ),
                                ),
                                title: const Text(
                                  'Guest marketplace',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w600,
                                    fontSize: 14,
                                  ),
                                ),
                                subtitle: const Text(
                                  'Explore listings as a guest',
                                  style: TextStyle(fontSize: 12),
                                ),
                                trailing: const Icon(Icons.chevron_right, size: 20),
                                onTap: () => context.go(AppRoutes.explore),
                              ),
                            ],
                          ),
                        ),
                      ),

                      const SizedBox(height: AppSpacing.lg),

                      // Section: Account Actions / Logout
                      const Text(
                        'ACCOUNT',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: AppColors.foregroundSecondary,
                          letterSpacing: 0.8,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Container(
                        decoration: BoxDecoration(
                          color: AppColors.surface,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: const Color(0xFFFEE2E2)),
                        ),
                        clipBehavior: Clip.antiAlias,
                        child: Material(
                          color: Colors.transparent,
                          child: ListTile(
                            onTap: _isLoggingOut ? null : _handleLogout,
                            leading: Container(
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: const Color(0xFFFEF2F2),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: _isLoggingOut
                                  ? const SizedBox(
                                      width: 20,
                                      height: 20,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        color: AppColors.criticalText,
                                      ),
                                    )
                                  : const Icon(
                                      Icons.logout_rounded,
                                      color: AppColors.criticalText,
                                      size: 20,
                                    ),
                            ),
                            title: Text(
                              _isLoggingOut ? 'Logging out...' : 'Log out',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 14,
                                color: AppColors.criticalText,
                              ),
                            ),
                            subtitle: const Text(
                              'Sign out of your host account on this device',
                              style: TextStyle(
                                fontSize: 12,
                                color: AppColors.foregroundSecondary,
                              ),
                            ),
                            trailing: const Icon(
                              Icons.arrow_forward_ios_rounded,
                              size: 14,
                              color: AppColors.criticalText,
                            ),
                          ),
                        ),
                      ),

                      const SizedBox(height: AppSpacing.lg),

                      const Center(
                        child: Text(
                          'Ilé Host · Your Home Away From Home',
                          style: TextStyle(
                            fontSize: 11,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.md),
                    ],
                  ),
                ),
    );
  }
}
