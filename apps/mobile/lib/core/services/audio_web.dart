// ignore_for_file: depend_on_referenced_packages
import 'dart:js_interop';
import 'package:web/web.dart' as web;

/// Plays audio directly via HTML5 AudioElement on web browsers.
///
/// Browsers block autoplay until a user gesture has occurred (autoplay policy).
/// This implementation:
/// 1. Creates a fresh AudioElement to avoid "already ended" state.
/// 2. Handles the Promise returned by play() via `.toDart.then()`.
/// 3. If blocked (NotAllowedError / before gesture), stores the asset path
///    to retry on the next user interaction via [retryPendingWebAudio].
void playNativeWebAudio(String assetPath) {
  _playWebAudioElement(assetPath);
}

String? _pendingAssetPath;

/// Retries the last blocked audio play on confirmed user gesture.
void retryPendingWebAudio() {
  final String? pending = _pendingAssetPath;
  if (pending != null) {
    _pendingAssetPath = null;
    _playWebAudioElement(pending);
  }
}

void _playWebAudioElement(String assetPath) {
  try {
    final web.HTMLAudioElement audio = web.HTMLAudioElement();
    audio.src = assetPath;
    audio.volume = 1.0;
    // play() returns a Promise — handle both success and rejection safely
    audio.play().toDart.then(
      (_) {
        _pendingAssetPath = null;
      },
      onError: (Object err) {
        // Autoplay blocked — queue for retry on next user interaction
        _pendingAssetPath = assetPath;
      },
    );
  } catch (_) {
    _pendingAssetPath = assetPath;
  }
}
