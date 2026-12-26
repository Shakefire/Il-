import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'app/app.dart';
import 'app/app_colors.dart';
import 'core/push/ile_firebase_options.dart';

/// Top-level background/terminated FCM handler (must be a top-level function).
@pragma('vm:entry-point')
Future<void> ileFirebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    final FirebaseOptions? options = IleFirebaseOptions.currentPlatform();
    if (options != null && Firebase.apps.isEmpty) {
      await Firebase.initializeApp(options: options);
    }
  } catch (err) {
    debugPrint('[IlePush] background init failed: $err');
  }
  debugPrint(
    '[IlePush] BG message id=${message.messageId} '
    'dataKeys=${message.data.keys.join(",")}',
  );
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.light,
      systemNavigationBarColor: AppColors.background,
      systemNavigationBarIconBrightness: Brightness.dark,
    ),
  );

  // Register background handler before runApp when Firebase is configured (native only).
  if (IleFirebaseOptions.isConfigured && !kIsWeb) {
    try {
      final FirebaseOptions? options = IleFirebaseOptions.currentPlatform();
      if (options != null && Firebase.apps.isEmpty) {
        await Firebase.initializeApp(options: options);
      }
      FirebaseMessaging.onBackgroundMessage(
        ileFirebaseMessagingBackgroundHandler,
      );
    } catch (err) {
      if (kDebugMode) {
        debugPrint('[IlePush] early Firebase bootstrap skipped: $err');
      }
    }
  }

  runApp(IleApp());
}
