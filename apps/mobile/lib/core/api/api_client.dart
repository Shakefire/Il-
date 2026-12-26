import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'api_config.dart';
import 'session_token_store.dart';

/// Thin HTTP client that hits the same backend contracts as `src/lib/api.ts`.
/// Session tokens are stored via [SessionTokenStore] (secure storage by default).
///
/// On 401: single-flight session refresh + one retry. Concurrent 401s share the
/// same refresh Future so hosts do not get kicked mid multi-file upload.
class ApiClient {
  ApiClient({
    http.Client? client,
    SessionTokenStore? tokenStore,
  })  : _client = client ?? http.Client(),
        _tokenStore = tokenStore ?? SecureSessionTokenStore();

  final http.Client _client;
  final SessionTokenStore _tokenStore;
  Future<bool>? _refreshInFlight;

  Future<String?> getToken() => _tokenStore.read();

  Future<void> setToken(String? token) => _tokenStore.write(token);

  Future<Map<String, String>> _headers({
    bool jsonBody = false,
    String? accessToken,
    bool multipart = false,
  }) async {
    final Map<String, String> headers = <String, String>{
      'Accept': 'application/json',
    };
    if (jsonBody && !multipart) {
      headers['Content-Type'] = 'application/json';
    }
    final String? session = await getToken();
    if (session != null && session.isNotEmpty) {
      headers['Authorization'] = 'Bearer $session';
    }
    if (accessToken != null && accessToken.isNotEmpty) {
      headers['X-Access-Token'] = accessToken;
    }
    return headers;
  }

  Uri _uri(String path, [Map<String, String>? query]) {
    final String normalized = path.startsWith('/') ? path : '/$path';
    return Uri.parse('${ApiConfig.baseUrl}$normalized').replace(
      queryParameters: query == null || query.isEmpty ? null : query,
    );
  }

  Uri _uploadUri(String path) {
    final String normalized = path.startsWith('/') ? path : '/$path';
    return Uri.parse('${ApiConfig.uploadBaseUrl}$normalized');
  }

  Future<bool> _refreshSessionOnce() async {
    if (_refreshInFlight != null) return _refreshInFlight!;
    _refreshInFlight = () async {
      try {
        final String? existing = await getToken();
        if (existing == null || existing.isEmpty) return false;
        final http.Response response = await _client
            .post(
              _uri('/api/auth/session/refresh'),
              headers: <String, String>{
                'Accept': 'application/json',
                'Authorization': 'Bearer $existing',
              },
            )
            .timeout(ApiConfig.timeout);
        if (response.statusCode < 200 || response.statusCode >= 300) {
          return false;
        }
        final dynamic body =
            response.body.isEmpty ? <String, dynamic>{} : jsonDecode(response.body);
        final String? token =
            body is Map ? body['token']?.toString() : null;
        if (token == null || token.isEmpty) return false;
        await setToken(token);
        return true;
      } catch (_) {
        return false;
      } finally {
        _refreshInFlight = null;
      }
    }();
    return _refreshInFlight!;
  }

  Future<dynamic> _sendWithAuthRetry(
    Future<http.Response> Function() send,
  ) async {
    http.Response response = await send().timeout(ApiConfig.timeout);
    if (response.statusCode != 401) {
      return _decode(response);
    }
    final bool refreshed = await _refreshSessionOnce();
    if (!refreshed) {
      return _decode(response);
    }
    response = await send().timeout(ApiConfig.timeout);
    return _decode(response);
  }

  Future<dynamic> get(
    String path, {
    Map<String, String>? query,
    String? accessToken,
  }) async {
    return _sendWithAuthRetry(
      () async => _client.get(
        _uri(path, query),
        headers: await _headers(accessToken: accessToken),
      ),
    );
  }

  Future<dynamic> post(
    String path, {
    Object? body,
    String? accessToken,
  }) async {
    return _sendWithAuthRetry(
      () async => _client.post(
        _uri(path),
        headers: await _headers(jsonBody: true, accessToken: accessToken),
        body: body == null ? null : jsonEncode(body),
      ),
    );
  }

  Future<dynamic> put(
    String path, {
    Object? body,
    String? accessToken,
  }) async {
    return _sendWithAuthRetry(
      () async => _client.put(
        _uri(path),
        headers: await _headers(jsonBody: true, accessToken: accessToken),
        body: body == null ? null : jsonEncode(body),
      ),
    );
  }

  Future<dynamic> patch(
    String path, {
    Object? body,
    String? accessToken,
  }) async {
    return _sendWithAuthRetry(
      () async => _client.patch(
        _uri(path),
        headers: await _headers(jsonBody: true, accessToken: accessToken),
        body: body == null ? null : jsonEncode(body),
      ),
    );
  }

  Future<dynamic> delete(
    String path, {
    Object? body,
    String? accessToken,
  }) async {
    return _sendWithAuthRetry(() async {
      final http.Request request = http.Request('DELETE', _uri(path));
      request.headers.addAll(
        await _headers(jsonBody: body != null, accessToken: accessToken),
      );
      if (body != null) {
        request.body = jsonEncode(body);
      }
      final http.StreamedResponse streamed = await _client.send(request);
      return http.Response.fromStream(streamed);
    });
  }

  /// Multipart upload (preferred over base64 for media).
  Future<dynamic> postMultipart(
    String path, {
    required List<http.MultipartFile> files,
    Map<String, String>? fields,
  }) async {
    return _sendWithAuthRetry(() async {
      final http.MultipartRequest request =
          http.MultipartRequest('POST', _uri(path));
      request.headers.addAll(await _headers(multipart: true));
      if (fields != null) {
        request.fields.addAll(fields);
      }
      request.files.addAll(files);
      final http.StreamedResponse streamed =
          await _client.send(request).timeout(const Duration(minutes: 3));
      return http.Response.fromStream(streamed);
    });
  }

  /// JSON POST against [ApiConfig.uploadBaseUrl] with the longer upload timeout.
  Future<dynamic> postUpload(String path, {Object? body}) async {
    return _sendWithAuthRetry(
      () async => _client
          .post(
            _uploadUri(path),
            headers: await _headers(jsonBody: true),
            body: body == null ? null : jsonEncode(body),
          )
          .timeout(ApiConfig.uploadTimeout),
    );
  }

  dynamic _decode(http.Response response) {
    dynamic body;
    try {
      body = response.body.isEmpty
          ? <String, dynamic>{}
          : jsonDecode(response.body);
    } catch (_) {
      body = <String, dynamic>{'error': response.body};
    }
    if (response.statusCode >= 200 && response.statusCode < 300) {
      return body;
    }
    final String message = body is Map
        ? ((body['message'] is String && (body['message'] as String).isNotEmpty)
            ? body['message'] as String
            : (body['error'] is String
                ? body['error'] as String
                : 'Request failed (${response.statusCode})'))
        : 'Request failed (${response.statusCode})';
    throw ApiException(
      message: message,
      statusCode: response.statusCode,
      body: body,
      code: body is Map ? body['code']?.toString() : null,
    );
  }

  void dispose() => _client.close();
}

class ApiException implements Exception {
  ApiException({
    required this.message,
    required this.statusCode,
    this.body,
    this.code,
  });

  final String message;
  final int statusCode;
  final dynamic body;
  final String? code;

  bool get isAuthRequired =>
      statusCode == 401 || code == 'AUTH_REQUIRED';

  bool get isForbidden => statusCode == 403;

  @override
  String toString() => message;
}
