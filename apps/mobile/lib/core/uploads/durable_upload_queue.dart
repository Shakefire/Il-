import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/ile_api.dart';

/// Lifecycle states for a durable media upload task.
enum UploadTaskStatus {
  queued,
  uploading,
  completed,
  failed,
  cancelled,
}

/// One media file associated with a host listing draft.
class DurableUploadTask {
  DurableUploadTask({
    required this.id,
    required this.propertyId,
    required this.localPath,
    required this.mimeType,
    required this.fileName,
    required this.createdAt,
    this.status = UploadTaskStatus.queued,
    this.progress = 0,
    this.attempts = 0,
    this.error,
    this.remoteUrl,
    this.storageKey,
    this.requiredForPublish = true,
  });

  final String id;
  final String propertyId;
  final String localPath;
  final String mimeType;
  final String fileName;
  final DateTime createdAt;
  final bool requiredForPublish;

  UploadTaskStatus status;
  double progress;
  int attempts;
  String? error;
  String? remoteUrl;
  String? storageKey;

  bool get isTerminal =>
      status == UploadTaskStatus.completed ||
      status == UploadTaskStatus.cancelled;

  bool get blocksPublish =>
      requiredForPublish &&
      (status == UploadTaskStatus.queued ||
          status == UploadTaskStatus.uploading ||
          status == UploadTaskStatus.failed);

  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'propertyId': propertyId,
        'localPath': localPath,
        'mimeType': mimeType,
        'fileName': fileName,
        'createdAt': createdAt.toIso8601String(),
        'status': status.name,
        'progress': progress,
        'attempts': attempts,
        'error': error,
        'remoteUrl': remoteUrl,
        'storageKey': storageKey,
        'requiredForPublish': requiredForPublish,
      };

  factory DurableUploadTask.fromJson(Map<String, dynamic> json) {
    return DurableUploadTask(
      id: json['id']?.toString() ?? '',
      propertyId: json['propertyId']?.toString() ?? '',
      localPath: json['localPath']?.toString() ?? '',
      mimeType: json['mimeType']?.toString() ?? 'image/jpeg',
      fileName: json['fileName']?.toString() ?? 'media.bin',
      createdAt: DateTime.tryParse(json['createdAt']?.toString() ?? '') ??
          DateTime.now(),
      status: UploadTaskStatus.values.firstWhere(
        (UploadTaskStatus s) => s.name == json['status'],
        orElse: () => UploadTaskStatus.queued,
      ),
      progress: (json['progress'] as num?)?.toDouble() ?? 0,
      attempts: (json['attempts'] as num?)?.toInt() ?? 0,
      error: json['error']?.toString(),
      remoteUrl: json['remoteUrl']?.toString(),
      storageKey: json['storageKey']?.toString(),
      requiredForPublish: json['requiredForPublish'] != false,
    );
  }
}

typedef UploadExecutor = Future<Map<String, dynamic>> Function(
  DurableUploadTask task,
  void Function(double progress) onProgress,
);

typedef DurablePathResolver = Future<Directory> Function();

/// Persistent, restart-safe media upload queue with bounded concurrency,
/// exponential backoff, cancel/remove, and publish gating.
class DurableUploadQueue extends ChangeNotifier {
  DurableUploadQueue({
    required IleApi api,
    UploadExecutor? executor,
    DurablePathResolver? pathResolver,
    this.maxConcurrency = 2,
    this.maxAttempts = 5,
    Random? random,
  })  : _api = api,
        _executor = executor,
        _pathResolver = pathResolver ?? _defaultDocsDir,
        _random = random ?? Random();

  static const String prefsKey = 'ile_durable_upload_queue_v1';
  static const int maxFileBytes = 15 * 1024 * 1024;

  final IleApi _api;
  final UploadExecutor? _executor;
  final DurablePathResolver _pathResolver;
  final int maxConcurrency;
  final int maxAttempts;
  final Random _random;

  final List<DurableUploadTask> _tasks = <DurableUploadTask>[];
  final Set<String> _activeIds = <String>{};
  bool _hydrated = false;
  bool _draining = false;

  List<DurableUploadTask> get tasks =>
      List<DurableUploadTask>.unmodifiable(_tasks);

  List<DurableUploadTask> tasksForProperty(String propertyId) => _tasks
      .where((DurableUploadTask t) => t.propertyId == propertyId)
      .toList(growable: false);

  bool get isHydrated => _hydrated;

  bool hasBlockingMedia(String propertyId) =>
      tasksForProperty(propertyId).any((DurableUploadTask t) => t.blocksPublish);

  String? publishBlockReason(String propertyId) {
    final List<DurableUploadTask> blocked = tasksForProperty(propertyId)
        .where((DurableUploadTask t) => t.blocksPublish)
        .toList();
    if (blocked.isEmpty) return null;
    final int pending = blocked
        .where((DurableUploadTask t) =>
            t.status == UploadTaskStatus.queued ||
            t.status == UploadTaskStatus.uploading)
        .length;
    final int failed = blocked
        .where((DurableUploadTask t) => t.status == UploadTaskStatus.failed)
        .length;
    if (failed > 0) {
      return 'Cannot publish while $failed media upload(s) failed. Retry or remove them first.';
    }
    return 'Cannot publish while $pending media upload(s) are still in progress.';
  }

  double propertyProgress(String propertyId) {
    final List<DurableUploadTask> rows = tasksForProperty(propertyId)
        .where((DurableUploadTask t) => t.status != UploadTaskStatus.cancelled)
        .toList();
    if (rows.isEmpty) return 1;
    final double sum =
        rows.fold<double>(0, (double a, DurableUploadTask t) => a + t.progress);
    return sum / rows.length;
  }

  Future<void> hydrate() async {
    if (_hydrated) return;
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    final String? raw = prefs.getString(prefsKey);
    if (raw != null && raw.isNotEmpty) {
      try {
        final List<dynamic> decoded = jsonDecode(raw) as List<dynamic>;
        _tasks
          ..clear()
          ..addAll(
            decoded
                .whereType<Map>()
                .map((Map e) =>
                    DurableUploadTask.fromJson(Map<String, dynamic>.from(e)))
                .where((DurableUploadTask t) => t.id.isNotEmpty),
          );
        for (final DurableUploadTask task in _tasks) {
          if (task.status == UploadTaskStatus.uploading) {
            task.status = UploadTaskStatus.queued;
            task.progress = 0;
          }
        }
      } catch (err) {
        debugPrint('[UploadQueue] hydrate parse failed: $err');
      }
    }
    _hydrated = true;
    notifyListeners();
    unawaited(drain());
  }

  Future<List<DurableUploadTask>> enqueueFiles({
    required String propertyId,
    required List<({String path, String mimeType, String fileName})> files,
    bool requiredForPublish = true,
  }) async {
    await hydrate();
    final Directory dir = await _pathResolver();
    final List<DurableUploadTask> created = <DurableUploadTask>[];
    for (final ({String path, String mimeType, String fileName}) file
        in files) {
      final File source = File(file.path);
      if (!await source.exists()) continue;
      final int length = await source.length();
      if (length > maxFileBytes) {
        final DurableUploadTask oversized = DurableUploadTask(
          id: _newId(),
          propertyId: propertyId,
          localPath: file.path,
          mimeType: file.mimeType,
          fileName: file.fileName,
          createdAt: DateTime.now(),
          status: UploadTaskStatus.failed,
          error: 'File exceeds 15MB limit',
          requiredForPublish: requiredForPublish,
        );
        _tasks.add(oversized);
        created.add(oversized);
        continue;
      }
      final String durableName = '${_newId()}_${file.fileName}';
      final String durablePath = '${dir.path}${Platform.pathSeparator}$durableName';
      await source.copy(durablePath);
      final DurableUploadTask task = DurableUploadTask(
        id: _newId(),
        propertyId: propertyId,
        localPath: durablePath,
        mimeType: file.mimeType,
        fileName: file.fileName,
        createdAt: DateTime.now(),
        requiredForPublish: requiredForPublish,
      );
      _tasks.add(task);
      created.add(task);
    }
    await _persist();
    notifyListeners();
    unawaited(drain());
    return created;
  }

  Future<List<DurableUploadTask>> enqueueBytes({
    required String propertyId,
    required List<({Uint8List bytes, String mimeType, String fileName})> files,
    bool requiredForPublish = true,
  }) async {
    await hydrate();
    final Directory dir = await _pathResolver();
    final List<DurableUploadTask> created = <DurableUploadTask>[];
    for (final ({Uint8List bytes, String mimeType, String fileName}) file
        in files) {
      if (file.bytes.length > maxFileBytes) {
        final DurableUploadTask oversized = DurableUploadTask(
          id: _newId(),
          propertyId: propertyId,
          localPath: '',
          mimeType: file.mimeType,
          fileName: file.fileName,
          createdAt: DateTime.now(),
          status: UploadTaskStatus.failed,
          error: 'File exceeds 15MB limit',
          requiredForPublish: requiredForPublish,
        );
        _tasks.add(oversized);
        created.add(oversized);
        continue;
      }
      final String durableName = '${_newId()}_${file.fileName}';
      final String durablePath = '${dir.path}${Platform.pathSeparator}$durableName';
      await File(durablePath).writeAsBytes(file.bytes, flush: true);
      final DurableUploadTask task = DurableUploadTask(
        id: _newId(),
        propertyId: propertyId,
        localPath: durablePath,
        mimeType: file.mimeType,
        fileName: file.fileName,
        createdAt: DateTime.now(),
        requiredForPublish: requiredForPublish,
      );
      _tasks.add(task);
      created.add(task);
    }
    await _persist();
    notifyListeners();
    unawaited(drain());
    return created;
  }

  Future<void> cancel(String taskId) async {
    final DurableUploadTask? task = _find(taskId);
    if (task == null) return;
    if (task.isTerminal) return;
    task.status = UploadTaskStatus.cancelled;
    task.progress = 0;
    task.error = 'Cancelled';
    _activeIds.remove(taskId);
    await _persist();
    notifyListeners();
    unawaited(drain());
  }

  Future<void> remove(String taskId, {bool deleteLocal = true}) async {
    final int index = _tasks.indexWhere((DurableUploadTask t) => t.id == taskId);
    if (index < 0) return;
    final DurableUploadTask task = _tasks.removeAt(index);
    _activeIds.remove(taskId);
    if (deleteLocal) {
      await _deleteLocal(task.localPath);
    }
    await _persist();
    notifyListeners();
    unawaited(drain());
  }

  Future<void> retry(String taskId) async {
    final DurableUploadTask? task = _find(taskId);
    if (task == null) return;
    if (task.status != UploadTaskStatus.failed &&
        task.status != UploadTaskStatus.cancelled) {
      return;
    }
    task.status = UploadTaskStatus.queued;
    task.error = null;
    task.progress = 0;
    await _persist();
    notifyListeners();
    unawaited(drain());
  }

  Future<void> drain() async {
    if (_draining) return;
    _draining = true;
    try {
      while (true) {
        while (_activeIds.length < maxConcurrency) {
          DurableUploadTask? next;
          for (final DurableUploadTask candidate in _tasks) {
            if (candidate.status == UploadTaskStatus.queued &&
                !_activeIds.contains(candidate.id)) {
              next = candidate;
              break;
            }
          }
          if (next == null) break;
          _activeIds.add(next.id);
          unawaited(_runTask(next));
        }
        if (_activeIds.isEmpty) break;
        await Future<void>.delayed(const Duration(milliseconds: 40));
      }
    } finally {
      _draining = false;
    }
  }

  Future<void> _runTask(DurableUploadTask task) async {
    if (task.status == UploadTaskStatus.cancelled) {
      _activeIds.remove(task.id);
      return;
    }
    task.status = UploadTaskStatus.uploading;
    task.progress = 0.05;
    task.attempts += 1;
    notifyListeners();
    await _persist();
    try {
      final UploadExecutor exec = _executor ?? _defaultExecutor;
      final Map<String, dynamic> result = await exec(task, (double p) {
        task.progress = p.clamp(0.05, 0.95);
        notifyListeners();
      });
      if (task.status == UploadTaskStatus.cancelled) {
        _activeIds.remove(task.id);
        return;
      }
      final String? url = result['url']?.toString();
      if (url == null || url.isEmpty) {
        throw StateError('Upload returned no url');
      }
      task.remoteUrl = url;
      task.storageKey = result['storageKey']?.toString();
      task.status = UploadTaskStatus.completed;
      task.progress = 1;
      task.error = null;
      await _deleteLocal(task.localPath);
    } catch (err) {
      if (task.status == UploadTaskStatus.cancelled) {
        _activeIds.remove(task.id);
        return;
      }
      final bool canRetry = task.attempts < maxAttempts;
      task.status =
          canRetry ? UploadTaskStatus.queued : UploadTaskStatus.failed;
      task.error = err.toString();
      task.progress = 0;
      if (canRetry) {
        final int delayMs =
            min(30000, 500 * pow(2, task.attempts - 1).toInt());
        await Future<void>.delayed(Duration(milliseconds: delayMs));
      }
    } finally {
      _activeIds.remove(task.id);
      await _persist();
      notifyListeners();
      unawaited(drain());
    }
  }

  Future<Map<String, dynamic>> _defaultExecutor(
    DurableUploadTask task,
    void Function(double progress) onProgress,
  ) async {
    onProgress(0.1);
    final File file = File(task.localPath);
    if (!await file.exists()) {
      throw StateError('Local media missing for ${task.id}');
    }
    final Uint8List bytes = await file.readAsBytes();
    onProgress(0.35);
    final String dataUri =
        'data:${task.mimeType};base64,${base64Encode(bytes)}';
    onProgress(0.55);
    final Map<String, dynamic> up = await _api.uploadImage(
      base64DataUriOrRaw: dataUri,
      folder: 'properties',
      propertyId: task.propertyId,
      mimeType: task.mimeType,
    );
    onProgress(0.9);
    return up;
  }

  DurableUploadTask? _find(String id) {
    for (final DurableUploadTask task in _tasks) {
      if (task.id == id) return task;
    }
    return null;
  }

  Future<void> _persist() async {
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    final String encoded =
        jsonEncode(_tasks.map((DurableUploadTask t) => t.toJson()).toList());
    await prefs.setString(prefsKey, encoded);
  }

  Future<void> _deleteLocal(String path) async {
    if (path.isEmpty) return;
    try {
      final File file = File(path);
      if (await file.exists()) {
        await file.delete();
      }
    } catch (_) {
      // Best-effort temp cleanup.
    }
  }

  String _newId() {
    final int stamp = DateTime.now().microsecondsSinceEpoch;
    final int noise = _random.nextInt(1 << 32);
    return 'upl_${stamp.toRadixString(16)}_$noise';
  }

  static Future<Directory> _defaultDocsDir() async {
    final Directory base = await getApplicationSupportDirectory();
    final Directory dir = Directory('${base.path}${Platform.pathSeparator}upload_queue');
    if (!await dir.exists()) {
      await dir.create(recursive: true);
    }
    return dir;
  }
}
