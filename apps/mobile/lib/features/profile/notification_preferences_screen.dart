import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/ile_api.dart';
import '../../core/guest_flow_errors.dart';
import '../../core/push/push_messaging_service.dart';
import '../../shared/widgets/ile_circular_back_button.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';

/// Syncs category + quiet-hours preferences to the backend.
/// Does not fake OS permission control — shows status only.
class NotificationPreferencesScreen extends StatefulWidget {
  const NotificationPreferencesScreen({super.key});

  @override
  State<NotificationPreferencesScreen> createState() =>
      _NotificationPreferencesScreenState();
}

class _NotificationPreferencesScreenState
    extends State<NotificationPreferencesScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _prefs = <Map<String, dynamic>>[];
  Map<String, dynamic> _settings = <String, dynamic>{};
  List<Map<String, dynamic>> _devices = <Map<String, dynamic>>[];
  String _permissionLabel = 'Unknown';

  static const List<String> _editableCategories = <String>[
    'booking',
    'payment',
    'reminder',
    'kyc',
    'listing',
    'review',
    'support',
    'marketing',
  ];

  static const Map<String, String> _categoryLabels = <String, String>{
    'booking': 'Bookings',
    'payment': 'Payments',
    'reminder': 'Stay reminders',
    'kyc': 'Host account',
    'listing': 'Property management',
    'review': 'Reviews',
    'support': 'Support',
    'marketing': 'Promotions',
  };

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
      final PushMessagingService push = context.read<PushMessagingService>();
      final Map<String, dynamic> body = await api.getNotificationPreferences();
      final Map<String, dynamic> devicesBody = await api.listNotificationDevices();
      final String permissionLabel = await _readPermission(push);
      if (!mounted) return;
      setState(() {
        _prefs = ((body['preferences'] as List<dynamic>?) ?? <dynamic>[])
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
        _settings = Map<String, dynamic>.from(
          (body['settings'] as Map?) ?? <String, dynamic>{},
        );
        _devices = ((devicesBody['devices'] as List<dynamic>?) ?? <dynamic>[])
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
        _permissionLabel = permissionLabel;
        _loading = false;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = GuestFlowError.from(err).message;
      });
    }
  }

  Future<String> _readPermission(PushMessagingService push) async {
    try {
      final dynamic status = await push.getPermissionStatus();
      final String raw = '$status';
      if (raw.contains('authorized') || raw.contains('provisional')) {
        return 'Granted';
      }
      if (raw.contains('denied')) {
        return 'Denied — change in system settings';
      }
      return 'Not determined';
    } catch (_) {
      return 'Unavailable';
    }
  }

  Future<void> _togglePush(String category, bool value) async {
    try {
      await context.read<IleApi>().updateNotificationPreference(
            category: category,
            pushEnabled: value,
          );
      await _load();
    } catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(GuestFlowError.from(err).message)),
      );
    }
  }

  Future<void> _patchSettings(Map<String, dynamic> patch) async {
    try {
      await context.read<IleApi>().updateNotificationSettings(patch);
      await _load();
    } catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(GuestFlowError.from(err).message)),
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
        title: Text('Notification settings', style: AppTypography.screenTitle),
      ),
      body: _loading
          ? const Center(child: IleLoadingIndicator())
          : _error != null
              ? IleErrorState(
                  title: 'Could not load settings',
                  message: _error!,
                  onRetry: _load,
                )
              : ListView(
                  padding: EdgeInsets.fromLTRB(
                    AppSpacing.screenHorizontal,
                    AppSpacing.screenHorizontal,
                    AppSpacing.screenHorizontal,
                    MediaQuery.paddingOf(context).bottom + AppSpacing.xxl,
                  ),
                  children: [
                    Text('Device alerts', style: AppTypography.cardTitle),
                    const SizedBox(height: 8),
                    Text(
                      _permissionLabel,
                      style: AppTypography.supporting,
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Manage notification permissions anytime in your phone settings.',
                      style: AppTypography.supporting,
                    ),
                    const SizedBox(height: 24),
                    Text('Quiet hours', style: AppTypography.cardTitle),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('Enable quiet hours'),
                      value: _settings['quietHoursEnabled'] == true,
                      onChanged: (bool v) =>
                          _patchSettings(<String, dynamic>{'quietHoursEnabled': v}),
                    ),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('Marketing & promotions'),
                      subtitle: const Text('Optional offers — off means no promo push/inbox'),
                      value: _settings['marketingOptIn'] != false,
                      onChanged: (bool v) =>
                          _patchSettings(<String, dynamic>{'marketingOptIn': v}),
                    ),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('Message preview on lock screen'),
                      value: _settings['messagePreviewEnabled'] != false,
                      onChanged: (bool v) => _patchSettings(
                        <String, dynamic>{'messagePreviewEnabled': v},
                      ),
                    ),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('Sound'),
                      value: _settings['soundEnabled'] != false,
                      onChanged: (bool v) =>
                          _patchSettings(<String, dynamic>{'soundEnabled': v}),
                    ),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('Vibration'),
                      value: _settings['vibrationEnabled'] != false,
                      onChanged: (bool v) =>
                          _patchSettings(<String, dynamic>{'vibrationEnabled': v}),
                    ),
                    const SizedBox(height: 24),
                    Text('Categories (push)', style: AppTypography.cardTitle),
                    const SizedBox(height: 8),
                    ..._editableCategories.map((String category) {
                      final Map<String, dynamic> row = _prefs.firstWhere(
                        (Map<String, dynamic> p) => p['category'] == category,
                        orElse: () => <String, dynamic>{
                          'category': category,
                          'pushEnabled': true,
                          'locked': false,
                        },
                      );
                      final bool locked = row['locked'] == true;
                      return SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(_categoryLabels[category] ?? category),
                        value: row['pushEnabled'] != false,
                        onChanged: locked
                            ? null
                            : (bool v) => _togglePush(category, v),
                      );
                    }),
                    const SizedBox(height: 24),
                    Text('Devices', style: AppTypography.cardTitle),
                    const SizedBox(height: 8),
                    if (_devices.isEmpty)
                      Text(
                        'No registered devices yet.',
                        style: AppTypography.supporting,
                      ),
                    ..._devices.map((Map<String, dynamic> d) {
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text('${d['platform']} · ${d['provider']}'),
                        subtitle: Text(
                          d['active'] == true ? 'Active' : 'Revoked',
                          style: AppTypography.supporting,
                        ),
                        trailing: Text(
                          '${d['tokenHint'] ?? ''}',
                          style: AppTypography.supporting,
                        ),
                      );
                    }),
                  ],
                ),
    );
  }
}
