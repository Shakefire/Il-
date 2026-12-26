import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

import '../api/ile_api.dart';
import '../services/notification_sound_service.dart';

/// Shared in-app inbox badge, notification list refresher, and sound alert trigger.
///
/// Features:
/// - Polling while authenticated and active; pauses in background.
/// - Unread badge count calculation.
/// - In-app audible chime for new incoming booking requests (debounced, never on historical load).
/// - Date grouping: Today, Yesterday, Earlier.
/// - Immediate refresh hook on foreground push messages.
class NotificationInboxStore extends ChangeNotifier
    with WidgetsBindingObserver {
  NotificationInboxStore(this._api);

  final IleApi _api;

  static const Duration _activePollInterval = Duration(seconds: 12);
  static const Duration _idlePollInterval = Duration(seconds: 45);

  Timer? _poll;
  bool _active = true;
  bool _authenticated = false;
  bool _loading = false;
  bool _initialLoadCompleted = false;
  int _unreadCount = 0;
  List<Map<String, dynamic>> _items = <Map<String, dynamic>>[];
  final Set<String> _knownIds = <String>{};
  String? _lastError;
  DateTime? _lastSyncedAt;

  int get unreadCount => _unreadCount;
  List<Map<String, dynamic>> get items =>
      List<Map<String, dynamic>>.unmodifiable(_items);
  bool get loading => _loading;
  String? get lastError => _lastError;
  DateTime? get lastSyncedAt => _lastSyncedAt;

  // ── Date Grouping Accessors for Notification Centre ───────────────────────

  List<Map<String, dynamic>> get todayItems => _filterByDateGroup(_DateGroup.today);
  List<Map<String, dynamic>> get yesterdayItems => _filterByDateGroup(_DateGroup.yesterday);
  List<Map<String, dynamic>> get earlierItems => _filterByDateGroup(_DateGroup.earlier);

  List<Map<String, dynamic>> _filterByDateGroup(_DateGroup group) {
    final DateTime now = DateTime.now();
    final DateTime startOfToday = DateTime(now.year, now.month, now.day);
    final DateTime startOfYesterday = startOfToday.subtract(const Duration(days: 1));

    return _items.where((Map<String, dynamic> item) {
      final String? raw = item['createdAt']?.toString();
      if (raw == null || raw.isEmpty) return group == _DateGroup.earlier;
      final DateTime? date = DateTime.tryParse(raw);
      if (date == null) return group == _DateGroup.earlier;

      final DateTime local = date.toLocal();
      if (local.isAfter(startOfToday)) {
        return group == _DateGroup.today;
      } else if (local.isAfter(startOfYesterday)) {
        return group == _DateGroup.yesterday;
      } else {
        return group == _DateGroup.earlier;
      }
    }).toList();
  }

  void attach() {
    WidgetsBinding.instance.addObserver(this);
    NotificationSoundService.instance.initialize();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _poll?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _active = true;
      _restartPoll();
      unawaited(refresh());
    } else if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive ||
        state == AppLifecycleState.detached) {
      _active = false;
      _poll?.cancel();
      _poll = null;
    }
  }

  void setAuthenticated(bool value) {
    if (_authenticated == value) return;
    _authenticated = value;
    if (!value) {
      _poll?.cancel();
      _poll = null;
      _unreadCount = 0;
      _items = <Map<String, dynamic>>[];
      _knownIds.clear();
      _initialLoadCompleted = false;
      _lastError = null;
      notifyListeners();
      return;
    }
    _restartPoll();
    unawaited(refresh());
  }

  void _restartPoll() {
    _poll?.cancel();
    if (!_authenticated || !_active) {
      _poll = null;
      return;
    }
    final Duration interval =
        _active ? _activePollInterval : _idlePollInterval;
    _poll = Timer.periodic(interval, (_) => unawaited(refresh()));
  }

  Future<void> refresh({int limit = 50}) async {
    if (!_authenticated) return;
    if (_loading) return;
    _loading = true;
    try {
      final Map<String, dynamic> body =
          await _api.getNotifications(limit: limit);
      final List<dynamic> raw =
          (body['notifications'] as List<dynamic>?) ?? <dynamic>[];
      final int next = (body['unreadCount'] as num?)?.toInt() ?? 0;
      final List<Map<String, dynamic>> fetched = raw
          .whereType<Map>()
          .map((Map e) => Map<String, dynamic>.from(e))
          .toList();

      // Check for incoming booking requests to play audible alert
      if (_initialLoadCompleted) {
        for (final Map<String, dynamic> item in fetched) {
          final String id = item['id']?.toString() ?? '';
          final bool isUnread = item['readAt'] == null && item['isRead'] != true;
          if (id.isNotEmpty && !_knownIds.contains(id) && isUnread) {
            _checkAndPlaySound(item);
          }
        }
      }

      // Record all known IDs
      for (final Map<String, dynamic> item in fetched) {
        final String id = item['id']?.toString() ?? '';
        if (id.isNotEmpty) _knownIds.add(id);
      }

      _initialLoadCompleted = true;
      _items = fetched;
      _unreadCount = next;
      _lastError = null;
      _lastSyncedAt = DateTime.now();
      notifyListeners();
    } catch (err) {
      _lastError = err.toString();
      if (kDebugMode) {
        debugPrint('[IleInbox] refresh failed: $err');
      }
    } finally {
      _loading = false;
    }
  }

  /// Triggers the booking chime if the notification is a relevant booking event.
  void _checkAndPlaySound(Map<String, dynamic> item) {
    final String eventType = (item['eventType'] ?? item['type'] ?? '').toString().toUpperCase();
    final String title = (item['title'] ?? '').toString().toLowerCase();
    final String entityType = (item['entityType'] ?? '').toString().toLowerCase();

    final bool isBookingAlert = eventType.contains('HOST_REQUEST') ||
        eventType.contains('HOST_BOOKING') ||
        eventType.contains('BOOKING_REQUEST') ||
        (entityType == 'booking' && title.contains('request')) ||
        title.contains('booking request') ||
        title.contains('wants to book');

    if (isBookingAlert) {
      final String eventId = item['id']?.toString() ?? item['entityId']?.toString() ?? '';
      NotificationSoundService.instance.playBookingChime(eventId: eventId);
    }
  }

  Future<void> markRead(String id) async {
    if (id.isEmpty) return;
    try {
      await _api.markNotificationRead(id);
      _items = _items.map((Map<String, dynamic> n) {
        if (n['id']?.toString() == id) {
          return <String, dynamic>{
            ...n,
            'readAt': DateTime.now().toIso8601String(),
            'isRead': true,
          };
        }
        return n;
      }).toList();
      _unreadCount = _items
          .where((Map<String, dynamic> n) =>
              n['readAt'] == null && n['isRead'] != true)
          .length;
      notifyListeners();
    } catch (err) {
      _lastError = err.toString();
    }
  }

  Future<void> markAllRead() async {
    try {
      await _api.markAllNotificationsRead();
      _items = _items
          .map(
            (Map<String, dynamic> n) => <String, dynamic>{
              ...n,
              'readAt': n['readAt'] ?? DateTime.now().toIso8601String(),
              'isRead': true,
            },
          )
          .toList();
      _unreadCount = 0;
      notifyListeners();
    } catch (err) {
      _lastError = err.toString();
    }
  }
}

enum _DateGroup { today, yesterday, earlier }
