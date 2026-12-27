import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/constants/app_routes.dart';
import '../../core/guest_flow_errors.dart';
import '../../core/push/push_messaging_service.dart';
import '../../core/services/notification_router.dart';
import '../../core/state/session_store.dart';
import '../../shared/widgets/editorial_chrome.dart';
import '../../shared/widgets/ile_circular_back_button.dart';
import '../../shared/widgets/ile_empty_state.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import '../../shared/widgets/skeleton/skeleton_text.dart';

const List<String> _filters = <String>[
  'all',
  'unread',
  'bookings',
  'payments',
  'reminders',
  'support',
  'promotions',
  'updates',
];

/// In-app notification centre backed by `/api/notifications`.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key, this.embedded = false});

  /// True when shown as the root Alerts tab inside [MarketplaceShell].
  final bool embedded;

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  bool _loading = true;
  bool _enablingPush = false;
  String? _error;
  String _filter = 'all';
  List<Map<String, dynamic>> _items = <Map<String, dynamic>>[];
  int _unread = 0;
  bool? _lastAuthed;
  String? _lastUserId;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final SessionStore? session = context.watch<SessionStore?>();
    if (session == null) return;
    final bool authed = session.isAuthenticated;
    final String? uid = session.currentUser?.id;
    if (_lastAuthed != null && (_lastAuthed != authed || _lastUserId != uid)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _load();
      });
    }
    _lastAuthed = authed;
    _lastUserId = uid;
  }

  Future<void> _handleEnablePush() async {
    setState(() => _enablingPush = true);
    final PushMessagingService push = context.read<PushMessagingService>();
    final PushEnableResult result = await push.enableAfterUserAction();
    if (!mounted) return;
    setState(() => _enablingPush = false);
    final String message = switch (result) {
      PushEnableResult.enabled => 'Push alerts enabled on this device.',
      PushEnableResult.denied =>
        'Notifications are turned off for Ilé in your phone settings.',
      PushEnableResult.unavailable =>
        'Push alerts are not available on this device right now.',
      PushEnableResult.noToken => 'Could not connect push alerts right now.',
      PushEnableResult.failed => 'Could not enable push alerts. Please try again.',
    };
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final String? token = await context.read<ApiClient>().getToken();
      if (token == null || token.isEmpty) {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _items = <Map<String, dynamic>>[];
          _unread = 0;
        });
        return;
      }
      final Map<String, dynamic> body =
          await context.read<IleApi>().getNotifications(
                category: _filter == 'unread' ? null : _filter,
                unreadOnly: _filter == 'unread',
              );
      final List<dynamic> raw =
          (body['notifications'] as List<dynamic>?) ?? <dynamic>[];
      if (!mounted) return;
      setState(() {
        _items = raw
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
        _unread = (body['unreadCount'] as num?)?.toInt() ?? 0;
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

  Future<void> _markAllRead() async {
    try {
      await context.read<IleApi>().markAllNotificationsRead();
      await _load();
    } catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(GuestFlowError.from(err).message)),
      );
    }
  }

  Future<void> _openItem(Map<String, dynamic> item) async {
    final String id = '${item['id'] ?? ''}';
    if (id.isNotEmpty && item['readAt'] == null) {
      try {
        await context.read<IleApi>().markNotificationRead(id);
      } catch (_) {}
    }
    if (!mounted) return;
    final bool authed = context.read<SessionStore?>()?.isAuthenticated ?? true;
    final String? deepLink = item['deepLink'] as String?;
    final String? entityId = item['entityId']?.toString();
    final String? eventType = item['eventType']?.toString();
    if ((deepLink != null && deepLink.isNotEmpty) ||
        (entityId != null && entityId.isNotEmpty) ||
        (eventType != null && eventType.isNotEmpty)) {
      NotificationRouter.navigate(
        context: context,
        isAuthenticated: authed,
        deepLink: deepLink,
        entityType: item['entityType'] as String?,
        entityId: entityId,
        eventType: eventType,
        data: item,
      );
      return;
    }
    await _load();
  }

  Map<String, List<Map<String, dynamic>>> _groupByDay(
    List<Map<String, dynamic>> items,
  ) {
    final DateTime now = DateTime.now();
    final DateTime today = DateTime(now.year, now.month, now.day);
    final DateTime yesterday = today.subtract(const Duration(days: 1));
    final Map<String, List<Map<String, dynamic>>> groups =
        <String, List<Map<String, dynamic>>>{
      'Today': <Map<String, dynamic>>[],
      'Yesterday': <Map<String, dynamic>>[],
      'Earlier': <Map<String, dynamic>>[],
    };
    for (final Map<String, dynamic> item in items) {
      final DateTime? created = DateTime.tryParse('${item['createdAt'] ?? ''}');
      if (created == null) {
        groups['Earlier']!.add(item);
        continue;
      }
      final DateTime day = DateTime(created.year, created.month, created.day);
      if (day == today) {
        groups['Today']!.add(item);
      } else if (day == yesterday) {
        groups['Yesterday']!.add(item);
      } else {
        groups['Earlier']!.add(item);
      }
    }
    return groups;
  }

  Widget _buildOverflowMenu() {
    return PopupMenuButton<String>(
      tooltip: 'Notification actions',
      icon: const Icon(Icons.more_horiz_rounded, color: EditorialColors.ink),
      onSelected: (String value) {
        if (value == 'preferences') {
          context.push(AppRoutes.notificationPreferences);
        } else if (value == 'push' && !_enablingPush) {
          _handleEnablePush();
        } else if (value == 'mark_all') {
          _markAllRead();
        }
      },
      itemBuilder: (BuildContext context) => <PopupMenuEntry<String>>[
        if (_unread > 0)
          const PopupMenuItem<String>(
            value: 'mark_all',
            child: Text('Mark all as read'),
          ),
        PopupMenuItem<String>(
          value: 'push',
          enabled: !_enablingPush,
          child: Text(_enablingPush ? 'Enabling alerts…' : 'Enable push alerts'),
        ),
        const PopupMenuItem<String>(
          value: 'preferences',
          child: Text('Notification settings'),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final Widget filterBar = SizedBox(
      height: 48,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.screenHorizontal),
        itemCount: _filters.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (BuildContext context, int index) {
          final String key = _filters[index];
          final bool selected = _filter == key;
          return FilterChip(
            label: Text(
              key[0].toUpperCase() + key.substring(1),
              style: AppTypography.supporting.copyWith(
                fontSize: 13,
                fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
                color: selected ? Colors.white : AppColors.foreground,
              ),
            ),
            selected: selected,
            selectedColor: AppColors.emerald,
            backgroundColor: AppColors.surface,
            checkmarkColor: Colors.white,
            side: BorderSide(
              color: selected ? AppColors.emerald : AppColors.border,
            ),
            onSelected: (_) {
              setState(() => _filter = key);
              _load();
            },
          );
        },
      ),
    );

    if (widget.embedded) {
      return Scaffold(
        backgroundColor: EditorialColors.background,
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              EditorialToolbar(
                title: 'Alerts',
                explorePill: true,
                trailing: _buildOverflowMenu(),
              ),
              filterBar,
              Expanded(
                child: RefreshIndicator(
                  onRefresh: _load,
                  child: _buildBody(),
                ),
              ),
            ],
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.background,
        foregroundColor: AppColors.foreground,
        systemOverlayStyle: SystemUiOverlayStyle.dark,
        elevation: 0,
        leading: const IleCircularBackButton(),
        title: Text('Notifications', style: AppTypography.screenTitle),
        actions: [
          IconButton(
            tooltip: 'Notification settings',
            onPressed: () => context.push(AppRoutes.notificationPreferences),
            icon: const Icon(Icons.tune_rounded),
          ),
          _buildOverflowMenu(),
        ],
      ),
      body: Column(
        children: [
          filterBar,
          Expanded(
            child: RefreshIndicator(
              onRefresh: _load,
              child: _buildBody(),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBody() {
    if (_loading) {
      return ListView(
        padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
        children: const [
          SkeletonText(lines: 2, widthFactor: 0.95),
          SizedBox(height: 16),
          SkeletonText(lines: 2, widthFactor: 0.8),
        ],
      );
    }
    if (_error != null) {
      return IleErrorState(
        title: 'Could not load notifications',
        message: _error!,
        onRetry: _load,
      );
    }

    return FutureBuilder<String?>(
      future: context.read<ApiClient>().getToken(),
      builder: (context, snap) {
        final String? token = snap.data;
        if (snap.connectionState != ConnectionState.done) {
          return const Center(child: IleLoadingIndicator());
        }
        if (token == null || token.isEmpty) {
          return ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
            children: [
              IleEmptyState(
                title: 'Sign in to view notifications',
                message:
                    'Booking updates and host responses appear here after you sign in.',
                icon: Icons.notifications_none_rounded,
                actionLabel: 'Sign in',
                onAction: () => context.push(AppRoutes.login),
              ),
            ],
          );
        }
        if (_items.isEmpty) {
          return ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
            children: const [
              IleEmptyState(
                title: 'No notifications yet',
                message:
                    'Booking confirmations, host updates, and payment receipts will appear here.',
                icon: Icons.notifications_none_rounded,
              ),
            ],
          );
        }

        final Map<String, List<Map<String, dynamic>>> groups =
            _groupByDay(_items);
        final List<Widget> children = <Widget>[];
        for (final String label in groups.keys) {
          final List<Map<String, dynamic>> section = groups[label]!;
          if (section.isEmpty) continue;
          children.add(
            Padding(
              padding: const EdgeInsets.only(top: 12, bottom: 8),
              child: Text(label, style: AppTypography.supporting),
            ),
          );
          for (final Map<String, dynamic> item in section) {
            final bool unread = item['readAt'] == null;
            children.add(
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Material(
                  color: unread
                      ? AppColors.surfaceMuted
                      : AppColors.background,
                  borderRadius: BorderRadius.circular(12),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(12),
                    onTap: () => _openItem(item),
                    child: Padding(
                      padding: const EdgeInsets.all(AppSpacing.md),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${item['title'] ?? 'Update'}',
                            style: AppTypography.cardTitle.copyWith(
                              fontWeight:
                                  unread ? FontWeight.w700 : FontWeight.w500,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '${item['body'] ?? ''}',
                            style: AppTypography.supporting,
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            );
          }
        }

        return ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(
            AppSpacing.screenHorizontal,
            AppSpacing.sm,
            AppSpacing.screenHorizontal,
            widget.embedded
                ? EditorialLayout.dockClearance(context) + 24
                : AppSpacing.xxl,
          ),
          children: children,
        );
      },
    );
  }
}
