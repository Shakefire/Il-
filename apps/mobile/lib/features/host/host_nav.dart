import 'package:flutter/material.dart';

/// Tab indices for the Ilé Host operations shell.
abstract final class HostTab {
  static const int home = 0;
  static const int properties = 1;
  static const int reservations = 2;
  static const int calendar = 3;
  static const int earnings = 4;
}

/// Central controller for programmatic host tab switching and filtering.
/// Decouples screens from the shell to avoid circular import issues in DDC.
class HostNavController {
  HostNavController._();
  static final HostNavController instance = HostNavController._();

  /// Currently selected tab index.
  final ValueNotifier<int> activeTab = ValueNotifier<int>(HostTab.home);

  /// Filter property status when switching to properties tab (e.g. 'ACTIVE', 'UNAVAILABLE', null).
  final ValueNotifier<String?> propertyFilter = ValueNotifier<String?>(null);

  /// Filter reservation status when switching to reservations tab.
  final ValueNotifier<String?> reservationFilter = ValueNotifier<String?>(null);

  /// Switch the host tab and optionally set or clear filters.
  void switchTo(
    int tab, {
    String? propertyFilter,
    bool clearPropertyFilter = false,
    String? reservationFilter,
    bool clearReservationFilter = false,
  }) {
    if (clearPropertyFilter) {
      this.propertyFilter.value = null;
    } else if (propertyFilter != null) {
      this.propertyFilter.value = propertyFilter;
    }
    if (clearReservationFilter) {
      this.reservationFilter.value = null;
    } else if (reservationFilter != null) {
      this.reservationFilter.value = reservationFilter;
    }
    if (activeTab.value != tab) {
      activeTab.value = tab;
    }
  }

  /// Global static helper for concise call sites.
  static void to(
    int tab, {
    String? propertyFilter,
    bool clearPropertyFilter = false,
    String? reservationFilter,
    bool clearReservationFilter = false,
  }) {
    instance.switchTo(
      tab,
      propertyFilter: propertyFilter,
      clearPropertyFilter: clearPropertyFilter,
      reservationFilter: reservationFilter,
      clearReservationFilter: clearReservationFilter,
    );
  }
}

/// Backward compatibility InheritedWidget wrapper.
class HostShellScope extends InheritedWidget {
  const HostShellScope({
    super.key,
    required this.switchTab,
    required super.child,
  });

  final void Function(int index) switchTab;

  static HostShellScope? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<HostShellScope>();

  static void goTab(BuildContext context, int index) {
    HostNavController.instance.switchTo(index);
    maybeOf(context)?.switchTab(index);
  }

  @override
  bool updateShouldNotify(HostShellScope oldWidget) => false;
}
