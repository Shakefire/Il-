import 'package:flutter/material.dart';

import '../profile/notifications_screen.dart';

/// Legacy route shim — guest-host messaging was removed.
/// `/inbox` now surfaces the in-app notification list.
class InboxScreen extends StatelessWidget {
  const InboxScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return const NotificationsScreen();
  }
}
