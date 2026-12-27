import 'package:firebase_messaging/firebase_messaging.dart';
import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/push/push_messaging_service.dart';
import '../../core/services/notification_router.dart';
import '../../core/services/notification_sound_service.dart';
import '../../core/state/notification_inbox_store.dart';
import '../../shared/widgets/ile_empty_state.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import 'host_chrome.dart';

/// Complete Host Notification Centre & Settings.
///
/// Features:
/// - Grouped notification list: Today, Yesterday, Earlier.
/// - Unread indicators and one-tap "Mark all read".
/// - Central deep-link routing on tap.
/// - In-app booking sound toggle + real-time preview button.
/// - External push status, toggle, and device settings link.
/// - Email & SMS multi-channel preference controls.
class HostNotificationsScreen extends StatefulWidget {
  const HostNotificationsScreen({super.key});

  @override
  State<HostNotificationsScreen> createState() =>
      _HostNotificationsScreenState();
}

class _HostNotificationsScreenState extends State<HostNotificationsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _preferences = <Map<String, dynamic>>[];
  bool _soundEnabled = true;
  AuthorizationStatus _pushAuthStatus = AuthorizationStatus.notDetermined;
  bool _pushConfigured = false;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _soundEnabled = NotificationSoundService.instance.isSoundEnabled;
    _load();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final IleApi api = context.read<IleApi>();
      final NotificationInboxStore inbox =
          context.read<NotificationInboxStore>();
      final PushMessagingService push = context.read<PushMessagingService>();

      final List<dynamic> results = await Future.wait<dynamic>(<Future<dynamic>>[
        inbox.refresh(limit: 50),
        api.getNotificationPreferences(),
        push.getPermissionStatus(),
        push.isPushEnabled(),
      ]);

      if (!mounted) return;
      final Map<String, dynamic> prefs =
          Map<String, dynamic>.from(results[1] as Map);
      final AuthorizationStatus auth = results[2] as AuthorizationStatus;
      final bool pushEnabled = results[3] as bool;

      setState(() {
        _preferences = ((prefs['preferences'] as List<dynamic>?) ?? <dynamic>[])
            .whereType<Map>()
            .map((Map e) => Map<String, dynamic>.from(e))
            .toList();
        _pushAuthStatus = auth;
        _pushConfigured = pushEnabled;
        _soundEnabled = NotificationSoundService.instance.isSoundEnabled;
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

  Future<void> _toggleSound(bool value) async {
    setState(() => _soundEnabled = value);
    await NotificationSoundService.instance.setSoundEnabled(value);
  }

  Future<void> _previewSound() async {
    await NotificationSoundService.instance.previewBookingChime();
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Playing Ilé booking chime preview'),
        duration: Duration(seconds: 2),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _togglePush(bool enable) async {
    final PushMessagingService push = context.read<PushMessagingService>();
    if (enable) {
      final PushEnableResult res = await push.enableAfterUserAction();
      if (!mounted) return;
      if (res == PushEnableResult.enabled) {
        setState(() => _pushConfigured = true);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Push notifications enabled for this device.'),
            behavior: SnackBarBehavior.floating,
          ),
        );
      } else if (res == PushEnableResult.denied) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Notification permission denied by device settings.'),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } else {
      await push.disablePush();
      if (!mounted) return;
      setState(() => _pushConfigured = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Device push notifications disabled.'),
          behavior: SnackBarBehavior.floating,
        ),
      );
    }
    final AuthorizationStatus auth = await push.getPermissionStatus();
    if (mounted) setState(() => _pushAuthStatus = auth);
  }

  Future<void> _togglePref(
    Map<String, dynamic> pref,
    String channel,
    bool value,
  ) async {
    try {
      await context.read<IleApi>().updateNotificationPreference(
            category: pref['category']?.toString() ?? 'HOST',
            emailEnabled: channel == 'email' ? value : null,
            smsEnabled: channel == 'sms' ? value : null,
            pushEnabled: channel == 'push' ? value : null,
            inboxEnabled: channel == 'inbox' ? value : null,
          );
      await _load();
    } on ApiException catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(err.message)));
    }
  }

  void _onNotificationTap(Map<String, dynamic> n) async {
    final String id = n['id']?.toString() ?? '';
    final NotificationInboxStore inbox = context.read<NotificationInboxStore>();

    // Mark as read immediately
    if (id.isNotEmpty && n['readAt'] == null && n['isRead'] != true) {
      unawaited(inbox.markRead(id));
    }

    // Resolve and navigate inside host context
    NotificationRouter.navigate(
      context: context,
      isAuthenticated: true,
      deepLink: n['deepLink']?.toString(),
      entityType: n['entityType']?.toString(),
      entityId: n['entityId']?.toString(),
      eventType: n['eventType']?.toString(),
      data: n,
      isHostContext: true,
    );
  }

  @override
  Widget build(BuildContext context) {
    final NotificationInboxStore inbox = context.watch<NotificationInboxStore>();
    final int unread = inbox.unreadCount;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: HostChromeAppBar(
        showBack: true,
        showNotifications: false,
        showProfile: false,
        title: unread > 0 ? 'Notifications ($unread)' : 'Notifications',
        actions: <Widget>[
          if (unread > 0)
            TextButton(
              onPressed: inbox.markAllRead,
              child: Text(
                'Mark all read',
                style: AppTypography.caption.copyWith(
                  color: AppColors.emerald,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
        ],
        bottom: TabBar(
          controller: _tabs,
          labelColor: AppColors.emerald,
          indicatorColor: AppColors.emerald,
          unselectedLabelColor: AppColors.foregroundSecondary,
          labelStyle:
              const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
          tabs: const <Widget>[
            Tab(text: 'Notifications'),
            Tab(text: 'Settings'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: IleLoadingIndicator())
          : _error != null
              ? IleErrorState(
                  title: 'Could not load notifications',
                  message: _error!,
                  onRetry: _load,
                )
              : TabBarView(
                  controller: _tabs,
                  children: <Widget>[
                    _buildNotificationsList(inbox),
                    _buildSettingsTab(),
                  ],
                ),
    );
  }

  // ── Tab 1: Grouped Notifications ──────────────────────────────────────────

  Widget _buildNotificationsList(NotificationInboxStore inbox) {
    final List<Map<String, dynamic>> today = inbox.todayItems;
    final List<Map<String, dynamic>> yesterday = inbox.yesterdayItems;
    final List<Map<String, dynamic>> earlier = inbox.earlierItems;

    if (inbox.items.isEmpty) {
      return RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          children: const <Widget>[
            SizedBox(height: 100),
            IleEmptyState(
              title: 'No notifications',
              message:
                  'Booking requests, reservation updates, and payment alerts will appear here.',
              icon: Icons.notifications_none_rounded,
            ),
          ],
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.screenHorizontal,
          vertical: AppSpacing.md,
        ),
        children: <Widget>[
          if (today.isNotEmpty) ...<Widget>[
            _buildSectionHeader('TODAY'),
            ...today.map(_buildNotificationTile),
            const SizedBox(height: AppSpacing.md),
          ],
          if (yesterday.isNotEmpty) ...<Widget>[
            _buildSectionHeader('YESTERDAY'),
            ...yesterday.map(_buildNotificationTile),
            const SizedBox(height: AppSpacing.md),
          ],
          if (earlier.isNotEmpty) ...<Widget>[
            _buildSectionHeader('EARLIER'),
            ...earlier.map(_buildNotificationTile),
          ],
        ],
      ),
    );
  }

  Widget _buildSectionHeader(String label) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
      child: Text(
        label,
        style: AppTypography.caption.copyWith(
          letterSpacing: 0.8,
          fontWeight: FontWeight.w700,
          color: AppColors.foregroundMuted,
        ),
      ),
    );
  }

  Widget _buildNotificationTile(Map<String, dynamic> n) {
    final bool unread = n['readAt'] == null && n['isRead'] != true;
    final String title = n['title']?.toString() ?? 'Notification';
    final String body = n['body']?.toString() ?? '';
    final String timeStr = _formatTimestamp(n['createdAt']?.toString());
    final String eventType = (n['eventType'] ?? '').toString();
    final bool isBooking = eventType.contains('BOOKING') ||
        eventType.contains('REQUEST') ||
        title.toLowerCase().contains('booking');

    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: MouseRegion(
        cursor: SystemMouseCursors.click,
        child: Material(
          color: unread ? AppColors.surface : AppColors.background,
          borderRadius: BorderRadius.circular(14),
          child: InkWell(
            onTap: () => _onNotificationTap(n),
            borderRadius: BorderRadius.circular(14),
            child: Container(
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: unread ? AppColors.border : AppColors.borderSubtle,
                ),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  // Icon indicator
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: unread
                          ? AppColors.emeraldLight
                          : AppColors.surfaceMuted,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      isBooking
                          ? Icons.luggage_outlined
                          : Icons.notifications_outlined,
                      size: 20,
                      color: unread
                          ? AppColors.emerald
                          : AppColors.foregroundSecondary,
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),

                  // Text content
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Row(
                          children: <Widget>[
                            Expanded(
                              child: Text(
                                title,
                                style: AppTypography.bodyMedium.copyWith(
                                  fontWeight:
                                      unread ? FontWeight.w700 : FontWeight.w600,
                                  color: AppColors.foreground,
                                ),
                              ),
                            ),
                            if (unread)
                              Container(
                                width: 8,
                                height: 8,
                                decoration: const BoxDecoration(
                                  color: AppColors.emerald,
                                  shape: BoxShape.circle,
                                ),
                              ),
                          ],
                        ),
                        if (body.isNotEmpty) ...<Widget>[
                          const SizedBox(height: 3),
                          Text(
                            body,
                            style: AppTypography.supporting.copyWith(
                              color: unread
                                  ? AppColors.foregroundSecondary
                                  : AppColors.foregroundMuted,
                            ),
                          ),
                        ],
                        const SizedBox(height: 6),
                        Text(
                          timeStr,
                          style: AppTypography.caption.copyWith(
                            fontSize: 12,
                            color: AppColors.foregroundMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: AppSpacing.xs),
                  const Icon(
                    Icons.chevron_right_rounded,
                    size: 18,
                    color: AppColors.foregroundMuted,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  String _formatTimestamp(String? iso) {
    if (iso == null || iso.isEmpty) return '';
    final DateTime? d = DateTime.tryParse(iso);
    if (d == null) return '';
    final DateTime local = d.toLocal();
    final String minute = local.minute.toString().padLeft(2, '0');
    final String hour = local.hour.toString().padLeft(2, '0');
    return '${local.day}/${local.month}/${local.year} · $hour:$minute';
  }

  // ── Tab 2: Settings ───────────────────────────────────────────────────────

  Widget _buildSettingsTab() {
    return ListView(
      padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
      children: <Widget>[
        // SECTION 1: External Push Notifications
        _buildSettingsCard(
          title: 'Push Notifications',
          subtitle: 'Receive alerts when the app is in the background or closed',
          child: Column(
            children: <Widget>[
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Device push notifications'),
                subtitle: Text(
                  _pushAuthStatus == AuthorizationStatus.authorized
                      ? 'System permission granted'
                      : _pushAuthStatus == AuthorizationStatus.denied
                          ? 'Permission denied in OS settings'
                          : 'Permission not yet requested',
                  style: AppTypography.caption,
                ),
                value: _pushConfigured,
                activeThumbColor: AppColors.emerald,
                onChanged: _togglePush,
              ),
              if (_pushAuthStatus == AuthorizationStatus.denied)
                Container(
                  margin: const EdgeInsets.only(top: 8),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppColors.warningBg,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.warningBorder),
                  ),
                  child: Row(
                    children: <Widget>[
                      const Icon(Icons.info_outline_rounded,
                          size: 18, color: AppColors.warningText),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Notifications are disabled in device settings. Open settings to restore push alerts.',
                          style: AppTypography.caption
                              .copyWith(color: AppColors.warningText),
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ),

        const SizedBox(height: AppSpacing.md),

        // SECTION 2: In-App Audible Booking Alert
        _buildSettingsCard(
          title: 'Booking Alert Sound',
          subtitle:
              'Play custom Ilé chime when new booking requests arrive while active',
          child: Column(
            children: <Widget>[
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Audible booking chime'),
                subtitle: const Text(
                  'Play the Ilé booking sound when new requests arrive',
                ),
                value: _soundEnabled,
                activeThumbColor: AppColors.emerald,
                onChanged: _toggleSound,
              ),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: _previewSound,
                  icon: const Icon(Icons.volume_up_rounded, size: 18),
                  label: const Text('Preview booking sound'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppColors.emerald,
                    side: const BorderSide(color: AppColors.emerald),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: AppSpacing.md),

        // SECTION 3: Multi-Channel Communication Preferences
        _buildSettingsCard(
          title: 'Communication Channels',
          subtitle: 'Choose channels for booking and account lifecycle events',
          child: _preferences.isEmpty
              ? const Padding(
                  padding: EdgeInsets.symmetric(vertical: 8),
                  child: Text('No custom preferences saved yet.'),
                )
              : Column(
                  children: _preferences.map((Map<String, dynamic> p) {
                    final String category =
                        p['category']?.toString() ?? 'BOOKING';
                    return ExpansionTile(
                      tilePadding: EdgeInsets.zero,
                      title: Text(
                        category,
                        style: AppTypography.bodyMedium
                            .copyWith(fontWeight: FontWeight.w600),
                      ),
                      children: <Widget>[
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('Email alerts'),
                          value: p['emailEnabled'] != false,
                          activeThumbColor: AppColors.emerald,
                          onChanged: (bool v) => _togglePref(p, 'email', v),
                        ),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('SMS messages'),
                          value: p['smsEnabled'] == true,
                          activeThumbColor: AppColors.emerald,
                          onChanged: (bool v) => _togglePref(p, 'sms', v),
                        ),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('Push notifications'),
                          value: p['pushEnabled'] != false,
                          activeThumbColor: AppColors.emerald,
                          onChanged: (bool v) => _togglePref(p, 'push', v),
                        ),
                      ],
                    );
                  }).toList(),
                ),
        ),
      ],
    );
  }

  Widget _buildSettingsCard({
    required String title,
    required String subtitle,
    required Widget child,
  }) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(title, style: AppTypography.sectionHeading),
          const SizedBox(height: 2),
          Text(subtitle, style: AppTypography.supporting),
          const SizedBox(height: AppSpacing.sm),
          const Divider(height: 1),
          const SizedBox(height: AppSpacing.sm),
          Material(
            color: Colors.transparent,
            child: child,
          ),
        ],
      ),
    );
  }
}
