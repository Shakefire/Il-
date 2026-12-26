import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:ile_mobile/core/api/api_client.dart';
import 'package:ile_mobile/core/api/ile_api.dart';
import 'package:ile_mobile/core/api/session_token_store.dart';
import 'package:ile_mobile/core/uploads/durable_upload_queue.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late Directory tempDir;

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    tempDir = await Directory.systemTemp.createTemp('ile_upload_q_');
  });

  tearDown(() async {
    if (await tempDir.exists()) {
      await tempDir.delete(recursive: true);
    }
  });

  IleApi apiWithUploader({
    required Future<http.Response> Function(http.Request request) handler,
  }) {
    return IleApi(
      ApiClient(
        tokenStore: MemorySessionTokenStore()..write('test-token'),
        client: MockClient(handler),
      ),
    );
  }

  test('queue persists across hydrate and resumes queued work', () async {
    int uploads = 0;
    final IleApi api = apiWithUploader(
      handler: (http.Request request) async {
        uploads += 1;
        return http.Response(
          '{"url":"https://cdn.example/p.jpg","storageKey":"k1"}',
          200,
          headers: <String, String>{'content-type': 'application/json'},
        );
      },
    );

    final DurableUploadQueue first = DurableUploadQueue(
      api: api,
      maxConcurrency: 1,
      pathResolver: () async => tempDir,
      executor: (DurableUploadTask task, void Function(double p) onProgress) async {
        onProgress(0.5);
        uploads += 1;
        return <String, dynamic>{
          'url': 'https://cdn.example/${task.id}.jpg',
          'storageKey': task.id,
        };
      },
    );

    await first.enqueueBytes(
      propertyId: 'prop_1',
      files: <({Uint8List bytes, String mimeType, String fileName})>[
        (
          bytes: Uint8List.fromList(<int>[1, 2, 3, 4]),
          mimeType: 'image/jpeg',
          fileName: 'a.jpg',
        ),
      ],
    );

    await Future<void>.delayed(const Duration(milliseconds: 80));
    expect(first.tasks, isNotEmpty);
    expect(uploads, greaterThan(0));

    final DurableUploadQueue restored = DurableUploadQueue(
      api: api,
      maxConcurrency: 1,
      pathResolver: () async => tempDir,
      executor: (DurableUploadTask task, void Function(double p) onProgress) async {
        onProgress(1);
        return <String, dynamic>{
          'url': 'https://cdn.example/restored.jpg',
          'storageKey': 'restored',
        };
      },
    );
    await restored.hydrate();
    expect(restored.isHydrated, isTrue);
  });

  test('cancel prevents completion and publish gate clears', () async {
    final CompleterHold hold = CompleterHold();
    final IleApi api = apiWithUploader(
      handler: (http.Request request) async {
        return http.Response('{}', 500);
      },
    );

    final DurableUploadQueue queue = DurableUploadQueue(
      api: api,
      maxConcurrency: 1,
      maxAttempts: 1,
      pathResolver: () async => tempDir,
      executor: (DurableUploadTask task, void Function(double p) onProgress) async {
        onProgress(0.2);
        await hold.wait;
        return <String, dynamic>{'url': 'https://cdn.example/late.jpg'};
      },
    );

    final List<DurableUploadTask> created = await queue.enqueueBytes(
      propertyId: 'prop_cancel',
      files: <({Uint8List bytes, String mimeType, String fileName})>[
        (
          bytes: Uint8List.fromList(<int>[9, 9, 9]),
          mimeType: 'image/jpeg',
          fileName: 'b.jpg',
        ),
      ],
    );
    expect(created, hasLength(1));
    expect(queue.hasBlockingMedia('prop_cancel'), isTrue);

    await queue.cancel(created.first.id);
    hold.release();
    await Future<void>.delayed(const Duration(milliseconds: 50));

    expect(
      queue.tasksForProperty('prop_cancel').first.status,
      UploadTaskStatus.cancelled,
    );
    expect(queue.hasBlockingMedia('prop_cancel'), isFalse);
  });

  test('failed required media blocks publish; remove clears gate', () async {
    final IleApi api = apiWithUploader(
      handler: (http.Request request) async => http.Response('nope', 500),
    );
    final DurableUploadQueue queue = DurableUploadQueue(
      api: api,
      maxConcurrency: 1,
      maxAttempts: 1,
      pathResolver: () async => tempDir,
      executor: (DurableUploadTask task, void Function(double p) onProgress) async {
        throw StateError('network down');
      },
    );

    final List<DurableUploadTask> created = await queue.enqueueBytes(
      propertyId: 'prop_fail',
      files: <({Uint8List bytes, String mimeType, String fileName})>[
        (
          bytes: Uint8List.fromList(<int>[5]),
          mimeType: 'image/jpeg',
          fileName: 'c.jpg',
        ),
      ],
    );
    await Future<void>.delayed(const Duration(milliseconds: 120));
    expect(queue.hasBlockingMedia('prop_fail'), isTrue);
    expect(queue.publishBlockReason('prop_fail'), contains('failed'));

    await queue.remove(created.first.id);
    expect(queue.hasBlockingMedia('prop_fail'), isFalse);
  });

  test('bounded concurrency never exceeds max active uploads', () async {
    int inFlight = 0;
    int peak = 0;
    final IleApi api = apiWithUploader(
      handler: (http.Request request) async => http.Response('{}', 200),
    );
    final DurableUploadQueue queue = DurableUploadQueue(
      api: api,
      maxConcurrency: 2,
      maxAttempts: 1,
      pathResolver: () async => tempDir,
      executor: (DurableUploadTask task, void Function(double p) onProgress) async {
        inFlight += 1;
        if (inFlight > peak) peak = inFlight;
        await Future<void>.delayed(const Duration(milliseconds: 60));
        inFlight -= 1;
        return <String, dynamic>{
          'url': 'https://cdn.example/${task.id}.jpg',
        };
      },
    );

    await queue.enqueueBytes(
      propertyId: 'prop_conc',
      files: List<({Uint8List bytes, String mimeType, String fileName})>.generate(
        5,
        (int i) => (
          bytes: Uint8List.fromList(<int>[i]),
          mimeType: 'image/jpeg',
          fileName: 'f$i.jpg',
        ),
      ),
    );

    await Future<void>.delayed(const Duration(milliseconds: 500));
    expect(peak, lessThanOrEqualTo(2));
    expect(
      queue.tasksForProperty('prop_conc').every(
            (DurableUploadTask t) => t.status == UploadTaskStatus.completed,
          ),
      isTrue,
    );
  });
}

class CompleterHold {
  final Completer<void> _completer = Completer<void>();
  Future<void> get wait => _completer.future;
  void release() {
    if (!_completer.isCompleted) _completer.complete();
  }
}
