import 'dart:async';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'audio_stub.dart' if (dart.library.js_interop) 'audio_web.dart' as platform_audio;

const String _prefsBookingSoundKey = 'ile_booking_sound_enabled';
const String _soundAssetPath = 'sounds/booking_chime.mp3';

/// Production audible alert service for Ilé host notifications.
///
/// Sound architecture by platform:
/// - **Web**: HTML5 AudioElement via `platform_audio.playNativeWebAudio`.
///   The element is recreated on each play to avoid "already ended" state.
///   Browser autoplay policy is handled: if the first play is blocked
///   (before any user gesture), the asset path is queued and retried
///   automatically on the next user gesture via [unlockWebAudio].
/// - **Android**: `AudioContextAndroid.media` with `gainTransientMayDuck`.
/// - **iOS**: `AVAudioSessionCategory.playback` with `duckOthers`.
/// - **Fallback**: `SystemSound.alert` and haptics on all platforms.
///
/// Deduplication by eventId prevents double-chimes from FCM + polling.
/// Throttling prevents overlapping chimes within 3.5 seconds.
class NotificationSoundService {
  NotificationSoundService._();

  static final NotificationSoundService instance = NotificationSoundService._();

  AudioPlayer? _player;
  bool _soundEnabled = true;
  bool _initialized = false;
  DateTime? _lastPlayedAt;
  final Set<String> _playedEventIds = <String>{};

  bool get isSoundEnabled => _soundEnabled;

  AudioPlayer _getOrCreatePlayer() {
    if (_player == null) {
      _player = AudioPlayer();
      if (kIsWeb) {
        _player!.audioCache.prefix = '';
      }
    }
    return _player!;
  }

  Source _resolveAudioSource() {
    if (kIsWeb) {
      return UrlSource('assets/$_soundAssetPath');
    }
    return AssetSource(_soundAssetPath);
  }

  /// Initialize sound preferences from persistent storage.
  Future<void> initialize() async {
    if (_initialized) return;
    _initialized = true;
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      _soundEnabled = prefs.getBool(_prefsBookingSoundKey) ?? true;
    } catch (err) {
      debugPrint('[IleSound] Failed to read sound preference: $err');
      _soundEnabled = true;
    }
  }

  /// Call after any confirmed user gesture on web to unblock autoplay.
  /// No-op on native platforms.
  void unlockWebAudio() {
    if (kIsWeb) {
      try {
        platform_audio.retryPendingWebAudio();
      } catch (_) {}
    }
  }

  /// Toggle or update the host's booking sound preference.
  Future<void> setSoundEnabled(bool enabled) async {
    _soundEnabled = enabled;
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_prefsBookingSoundKey, enabled);
    } catch (err) {
      debugPrint('[IleSound] Failed to persist sound preference: $err');
    }
  }

  /// Play the distinctive Ilé booking chime if enabled and not debounced.
  /// [eventId] is an optional unique event / booking / message ID for deduplication.
  Future<bool> playBookingChime({String? eventId}) async {
    await initialize();

    if (!_soundEnabled) {
      debugPrint('[IleSound] Booking sound is muted by host preference.');
      return false;
    }

    // Deduplication by eventId
    if (eventId != null && eventId.isNotEmpty) {
      if (_playedEventIds.contains(eventId)) {
        debugPrint('[IleSound] Skipping duplicate chime for eventId=$eventId');
        return false;
      }
      _playedEventIds.add(eventId);
      // Keep memory bounded
      if (_playedEventIds.length > 200) {
        _playedEventIds.clear();
        _playedEventIds.add(eventId);
      }
    }

    // Throttling: avoid overlapping chimes within 3.5 seconds
    final DateTime now = DateTime.now();
    if (_lastPlayedAt != null &&
        now.difference(_lastPlayedAt!).inMilliseconds < 3500) {
      debugPrint('[IleSound] Throttling overlapping booking chime.');
      return false;
    }
    _lastPlayedAt = now;

    // Trigger physical haptic feedback immediately
    try {
      HapticFeedback.heavyImpact();
    } catch (_) {}

    // Web: use HTML5 AudioElement (handles autoplay retry internally)
    if (kIsWeb) {
      try {
        platform_audio.playNativeWebAudio('assets/$_soundAssetPath');
      } catch (_) {}
      // On web the HTML5 element is the primary path; audioplayers is secondary
      // but still attempt it so the AudioContext gets resumed
      try {
        final AudioPlayer player = _getOrCreatePlayer();
        await player.stop();
        await player.setVolume(1.0);
        await player.play(_resolveAudioSource());
      } catch (_) {
        // Expected on web if AudioContext is still suspended — HTML5 element handles it
      }
      return true;
    }

    try {
      final AudioPlayer player = _getOrCreatePlayer();
      await player.stop();
      await player.setAudioContext(AudioContext(
        android: const AudioContextAndroid(
          isSpeakerphoneOn: true,
          stayAwake: false,
          contentType: AndroidContentType.music,
          usageType: AndroidUsageType.media,
          audioFocus: AndroidAudioFocus.gainTransientMayDuck,
        ),
        iOS: AudioContextIOS(
          category: AVAudioSessionCategory.playback,
          options: const <AVAudioSessionOptions>{
            AVAudioSessionOptions.duckOthers,
          },
        ),
      ));

      await player.setVolume(1.0);
      await player.play(_resolveAudioSource());
      debugPrint('[IleSound] Successfully played booking chime: $_soundAssetPath');
      return true;
    } catch (err) {
      debugPrint('[IleSound] Error playing booking chime via AudioPlayer: $err');
      // Secondary fallback to platform system alert sound
      try {
        await SystemSound.play(SystemSoundType.alert);
      } catch (_) {}
      return false;
    }
  }

  /// Explicit preview trigger for Settings screen (plays regardless of toggle).
  /// Also unlocks web audio context via user-gesture path.
  Future<void> previewBookingChime() async {
    try {
      HapticFeedback.selectionClick();
    } catch (_) {}

    if (kIsWeb) {
      // Always attempt HTML5 path on preview — this IS a user gesture
      try {
        platform_audio.playNativeWebAudio('assets/$_soundAssetPath');
      } catch (_) {}
      // Also try audioplayers to warm up the AudioContext
      try {
        final AudioPlayer player = _getOrCreatePlayer();
        await player.stop();
        await player.setVolume(1.0);
        await player.play(_resolveAudioSource());
      } catch (_) {}
      debugPrint('[IleSound] Previewing booking chime (web).');
      return;
    }

    try {
      final AudioPlayer player = _getOrCreatePlayer();
      await player.stop();
      await player.setVolume(1.0);
      await player.play(_resolveAudioSource());
      debugPrint('[IleSound] Previewing booking chime.');
    } catch (err) {
      debugPrint('[IleSound] Error previewing chime: $err');
      try {
        await SystemSound.play(SystemSoundType.alert);
      } catch (_) {}
    }
  }

  /// Release audio player resources on app teardown.
  Future<void> dispose() async {
    await _player?.stop();
    await _player?.dispose();
    _player = null;
  }
}
