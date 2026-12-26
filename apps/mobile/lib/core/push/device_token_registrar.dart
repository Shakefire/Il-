import 'package:flutter/foundation.dart';

import '../api/api_client.dart';
import '../api/ile_api.dart';

/// Thin client around `/api/notifications/devices` for FCM / web-push tokens.
/// Kept separate from Firebase so unit tests can mock registration without SDK.
class DeviceTokenRegistrar {
  DeviceTokenRegistrar(this._api);

  final IleApi _api;

  Future<void> register({
    required String token,
    required String platform,
    String provider = 'fcm',
    String? appVersion,
  }) async {
    try {
      await _api.registerDeviceToken(
        token: token,
        platform: platform,
        provider: provider,
        appVersion: appVersion,
      );
    } on ApiException catch (err) {
      // Token sync before login (or after logout) is expected to 401 — not a crash.
      if (err.isAuthRequired || err.statusCode == 401) {
        debugPrint(
          '[IlePush] device token sync skipped (auth required) '
          'code=${err.code ?? "AUTH_REQUIRED"}',
        );
        return;
      }
      debugPrint('[IlePush] device token register failed: ${err.message}');
      rethrow;
    }
  }

  Future<void> revoke(String token) async {
    try {
      await _api.revokeDeviceToken(token);
    } on ApiException catch (err) {
      if (err.isAuthRequired || err.statusCode == 401) {
        debugPrint('[IlePush] device token revoke skipped (auth required)');
        return;
      }
      rethrow;
    }
  }
}
