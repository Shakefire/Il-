import 'package:flutter/foundation.dart';

/// Backend base URL — Ilé production API.
///
/// Native mobile talks to Railway Fastify directly. Vercel (ilestays.ng) App
/// Router currently signs sessions with a mismatched/default SESSION_SECRET,
/// so Bearer tokens from edge login fail on Railway uploads/rewrites with
/// "Session expired or missing". One origin + one secret fixes auth globally.
///
/// Override at build/run time:
/// `flutter build apk --release --dart-define=API_BASE_URL=https://il-production.up.railway.app`
abstract final class ApiConfig {
  static const String _envUrl = String.fromEnvironment('API_BASE_URL');
  static const String _uploadEnvUrl = String.fromEnvironment('UPLOAD_BASE_URL');

  static const String _railwayProduction =
      'https://il-production.up.railway.app';

  static String get baseUrl {
    if (_envUrl.isNotEmpty) return _envUrl;
    if (kIsWeb) {
      // In Flutter Web development mode, route through the local CORS proxy
      return 'http://127.0.0.1:4000';
    }
    return _railwayProduction;
  }

  /// Large media uploads use the same Fastify origin as [baseUrl] so session
  /// tokens validate with one SESSION_SECRET. Override only when debugging.
  static String get uploadBaseUrl {
    if (_uploadEnvUrl.isNotEmpty) return _uploadEnvUrl;
    if (kIsWeb) return baseUrl;
    if (_envUrl.isNotEmpty) return _envUrl;
    return _railwayProduction;
  }

  static const Duration timeout = Duration(seconds: 30);

  /// Media uploads need a longer window than typical JSON API calls.
  static const Duration uploadTimeout = Duration(seconds: 120);
}
