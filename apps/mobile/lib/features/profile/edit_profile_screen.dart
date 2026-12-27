import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/state/session_store.dart';
import '../../shared/widgets/widgets.dart';

/// Guest profile edit — PATCH `/api/auth/profile` (name + phone; email read-only).
class EditProfileScreen extends StatefulWidget {
  const EditProfileScreen({super.key});

  @override
  State<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends State<EditProfileScreen> {
  final TextEditingController _firstName = TextEditingController();
  final TextEditingController _lastName = TextEditingController();
  final TextEditingController _phone = TextEditingController();
  final TextEditingController _email = TextEditingController();
  bool _loading = true;
  bool _saving = false;
  String? _loadError;

  @override
  void initState() {
    super.initState();
    _hydrate();
  }

  @override
  void dispose() {
    _firstName.dispose();
    _lastName.dispose();
    _phone.dispose();
    _email.dispose();
    super.dispose();
  }

  Future<void> _hydrate() async {
    setState(() {
      _loading = true;
      _loadError = null;
    });
    try {
      final Map<String, dynamic>? user =
          await context.read<IleApi>().getCurrentUser();
      if (!mounted) return;
      if (user != null) {
        _firstName.text = '${user['firstName'] ?? ''}';
        _lastName.text = '${user['lastName'] ?? ''}';
        _phone.text = '${user['phone'] ?? ''}';
        _email.text = '${user['email'] ?? ''}';
      }
      setState(() => _loading = false);
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadError = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadError = 'Could not load your profile details. Please try again.';
      });
    }
  }

  Future<void> _save() async {
    if (_saving) return;
    final String first = _firstName.text.trim();
    final String last = _lastName.text.trim();
    if (first.isEmpty || last.isEmpty) {
      IleAlert.showSnackBar(
        context: context,
        message: 'Please enter both your first and last name.',
        tone: IleAlertTone.critical,
      );
      return;
    }
    setState(() => _saving = true);
    final SessionStore? session = context.read<SessionStore?>();
    try {
      await context.read<IleApi>().updateProfile(
            firstName: first,
            lastName: last,
            phone: _phone.text.trim(),
          );
      await session?.refreshUser();
      if (!mounted) return;
      setState(() => _saving = false);
      IleAlert.showSnackBar(
        context: context,
        message: 'Profile updated.',
        tone: IleAlertTone.success,
      );
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() => _saving = false);
      IleAlert.showSnackBar(
        context: context,
        message: err.message,
        tone: IleAlertTone.critical,
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => _saving = false);
      IleAlert.showSnackBar(
        context: context,
        message: 'Unable to save profile.',
        tone: IleAlertTone.critical,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.background,
        foregroundColor: AppColors.foreground,
        systemOverlayStyle: SystemUiOverlayStyle.dark,
        elevation: 0,
        leading: const IleCircularBackButton(),
        title: Text('Edit profile', style: AppTypography.screenTitle),
      ),
      body: _loading
          ? const Center(child: IleLoadingIndicator())
          : _loadError != null
              ? IleErrorState(
                  title: 'Could not load profile',
                  message: _loadError!,
                  onRetry: _hydrate,
                )
              : ListView(
                  padding: EdgeInsets.fromLTRB(
                    AppSpacing.screenHorizontal,
                    AppSpacing.screenHorizontal,
                    AppSpacing.screenHorizontal,
                    MediaQuery.paddingOf(context).bottom + AppSpacing.xxl,
                  ),
              children: [
                IleInput(
                  controller: _firstName,
                  label: 'First name',
                  hintText: 'First name',
                ),
                const SizedBox(height: AppSpacing.sm),
                IleInput(
                  controller: _lastName,
                  label: 'Last name',
                  hintText: 'Last name',
                ),
                const SizedBox(height: AppSpacing.sm),
                IleInput(
                  controller: _phone,
                  label: 'Phone',
                  hintText: '0803…',
                  keyboardType: TextInputType.phone,
                ),
                const SizedBox(height: AppSpacing.sm),
                IleInput(
                  controller: _email,
                  label: 'Email',
                  hintText: 'Email',
                  enabled: false,
                ),
                const SizedBox(height: AppSpacing.md),
                Text(
                  'Email changes require support. Phone changes need re-verification.',
                  style: AppTypography.caption,
                ),
                const SizedBox(height: AppSpacing.xl),
                IleButton(
                  label: 'Save',
                  onPressed: _saving ? null : _save,
                  isLoading: _saving,
                  isExpanded: true,
                ),
              ],
            ),
    );
  }
}
