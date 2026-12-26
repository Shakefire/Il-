import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_typography.dart';
import '../../core/constants/app_assets.dart';
import '../../core/constants/app_routes.dart';
import '../../core/host_messages.dart';
import '../../core/state/notification_inbox_store.dart';

// ---------------------------------------------------------------------------
// HostChromeAppBar — Authoritative Host Top Navigation Bar.
// Reuses marketplace top nav styling (warm ivory #FAFAF8, hairline divider,
// dark ink typography, 44px touch targets on action icons).
// Layout:
// - Left: circular back button (if showBack) or "Ilé Host" brandmark / screen title
// - Right: cleanly spaced circular action buttons (add, visibility, notifications with gold badge, profile)
// ---------------------------------------------------------------------------

class HostChromeAppBar extends StatefulWidget implements PreferredSizeWidget {
  const HostChromeAppBar({
    super.key,
    required this.title,
    this.showBack = false,
    this.showBrand = false,
    this.showNotifications = true,
    this.showProfile = true,
    this.statusPill,
    this.actions = const <Widget>[],
    this.onBack,
    this.trailing,
    this.bottom,
  });

  /// Screen title. Ignored when [showBrand] is true.
  final String title;

  /// True → show circular back button; False → top-level tab header.
  final bool showBack;

  /// True → render "Ilé Host" wordmark with emerald accent dot.
  final bool showBrand;

  /// Whether to show the notification bell in the action bar.
  final bool showNotifications;

  /// Whether to show the profile icon (only on top-level tabs).
  final bool showProfile;

  /// Optional compact status pill next to brand/title.
  final Widget? statusPill;

  /// Contextual actions placed before notifications in the action bar.
  final List<Widget> actions;

  /// Custom back handler. If null, uses [Navigator.pop] / [GoRouter.pop].
  final VoidCallback? onBack;

  /// Replaces trailing action icons when provided.
  final Widget? trailing;

  /// Optional widget displayed below the top nav bar (e.g. TabBar).
  final PreferredSizeWidget? bottom;

  @override
  Size get preferredSize => Size.fromHeight(
      kToolbarHeight + (bottom?.preferredSize.height ?? 0) + 1);

  @override
  State<HostChromeAppBar> createState() => _HostChromeAppBarState();
}

class _HostChromeAppBarState extends State<HostChromeAppBar>
    with WidgetsBindingObserver {
  static Timer? _sharedPoll;
  static int _activeNotificationListeners = 0;

  @override
  void initState() {
    super.initState();
    if (widget.showNotifications) {
      WidgetsBinding.instance.addObserver(this);
      _activeNotificationListeners += 1;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        final NotificationInboxStore inbox =
            context.read<NotificationInboxStore>();
        if (_activeNotificationListeners == 1) {
          inbox.refresh(limit: 1);
        }
        _sharedPoll ??= Timer.periodic(const Duration(seconds: 15), (_) {
          if (_activeNotificationListeners > 0) {
            inbox.refresh(limit: 1);
          }
        });
      });
    }
  }

  @override
  void dispose() {
    if (widget.showNotifications) {
      _activeNotificationListeners =
          (_activeNotificationListeners - 1).clamp(0, 999);
      if (_activeNotificationListeners == 0) {
        _sharedPoll?.cancel();
        _sharedPoll = null;
      }
      WidgetsBinding.instance.removeObserver(this);
    }
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && widget.showNotifications) {
      context.read<NotificationInboxStore>().refresh(limit: 1);
    }
  }

  void _handleBack() {
    if (widget.onBack != null) {
      widget.onBack!();
      return;
    }
    if (context.canPop()) {
      context.pop();
      return;
    }
    if (Navigator.of(context).canPop()) {
      Navigator.of(context).pop();
      return;
    }
    context.go(AppRoutes.hostDashboard);
  }

  @override
  Widget build(BuildContext context) {
    final int unread = widget.showNotifications
        ? context.watch<NotificationInboxStore>().unreadCount
        : 0;

    final Widget baseTitle = widget.showBrand
        ? const _HostBrandMark()
        : Text(
            widget.title,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.screenTitle.copyWith(
              color: EditorialColors.ink,
              fontSize: 20,
              fontWeight: FontWeight.w700,
            ),
          );

    final Widget titleWidget = widget.statusPill == null
        ? baseTitle
        : Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: <Widget>[
              Flexible(child: baseTitle),
              const SizedBox(width: 8),
              widget.statusPill!,
            ],
          );

    final List<Widget> actionList = <Widget>[
      ...widget.actions.map(
        (Widget a) => Padding(
          padding: const EdgeInsets.only(left: 8),
          child: a,
        ),
      ),
      if (widget.showNotifications)
        Padding(
          padding: const EdgeInsets.only(left: 8),
          child: HostChromeActionButton(
            tooltip: 'Notifications',
            onTap: () async {
              final NotificationInboxStore inbox =
                  context.read<NotificationInboxStore>();
              await context.push(AppRoutes.hostNotifications);
              if (mounted) inbox.refresh(limit: 1);
            },
            child: Badge(
              isLabelVisible: unread > 0,
              label: Text(unread > 99 ? '99+' : '$unread'),
              backgroundColor: EditorialColors.gold,
              textColor: AppColors.charcoal,
              textStyle: const TextStyle(
                fontWeight: FontWeight.w700,
                fontSize: 10,
              ),
              child: const Icon(
                Icons.notifications_none_rounded,
                size: 20,
                color: EditorialColors.ink,
              ),
            ),
          ),
        ),
      if (widget.showProfile && !widget.showBack)
        Padding(
          padding: const EdgeInsets.only(left: 8),
          child: HostChromeActionButton(
            tooltip: 'Host profile',
            onTap: () => context.push(AppRoutes.hostProfile),
            child: const Icon(
              Icons.person_outline_rounded,
              size: 20,
              color: EditorialColors.ink,
            ),
          ),
        ),
      const SizedBox(width: 14),
    ];

    return AppBar(
      backgroundColor: EditorialColors.background,
      foregroundColor: EditorialColors.ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      systemOverlayStyle: SystemUiOverlayStyle.dark,
      centerTitle: false,
      titleSpacing: widget.showBack ? 0 : 16,
      leading: widget.showBack
          ? Padding(
              padding: const EdgeInsets.only(left: 12),
              child: Center(
                child: MouseRegion(
                  cursor: SystemMouseCursors.click,
                  child: Material(
                    color: EditorialColors.card,
                    shape: const CircleBorder(
                      side: BorderSide(color: EditorialColors.stroke),
                    ),
                    child: InkWell(
                      customBorder: const CircleBorder(),
                      onTap: _handleBack,
                      child: const SizedBox(
                        width: 44,
                        height: 44,
                        child: Icon(
                          Icons.arrow_back_ios_new_rounded,
                          size: 16,
                          color: EditorialColors.ink,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            )
          : null,
      automaticallyImplyLeading: false,
      title: titleWidget,
      actions: widget.trailing != null
          ? <Widget>[widget.trailing!, const SizedBox(width: 16)]
          : actionList,
      bottom: PreferredSize(
        preferredSize:
            Size.fromHeight((widget.bottom?.preferredSize.height ?? 0) + 1),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            if (widget.bottom != null) widget.bottom!,
            Container(height: 1, color: EditorialColors.headerRule),
          ],
        ),
      ),
    );
  }
}

/// Circular, cleanly styled top bar action button matching the marketplace design.
class HostChromeActionButton extends StatelessWidget {
  const HostChromeActionButton({
    super.key,
    required this.tooltip,
    required this.onTap,
    required this.child,
  });

  final String tooltip;
  final VoidCallback onTap;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      child: Material(
        color: EditorialColors.card,
        shape: const CircleBorder(
          side: BorderSide(color: EditorialColors.stroke),
        ),
        child: Tooltip(
          message: tooltip,
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: onTap,
            child: SizedBox(
              width: 44,
              height: 44,
              child: Center(child: child),
            ),
          ),
        ),
      ),
    );
  }
}

class _HostBrandMark extends StatelessWidget {
  const _HostBrandMark();

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: <Widget>[
        ClipRRect(
          borderRadius: BorderRadius.circular(8),
          child: Container(
            width: 30,
            height: 30,
            color: Colors.white,
            padding: const EdgeInsets.all(2),
            child: Image.asset(
              AppAssets.brandLogo,
              fit: BoxFit.contain,
              errorBuilder: (_, _, _) => const SizedBox.shrink(),
            ),
          ),
        ),
        const SizedBox(width: 8),
        Flexible(
          child: Text(
            'Ilé Host',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.wordmark.copyWith(
              fontSize: 21,
              color: EditorialColors.ink,
              fontWeight: FontWeight.w400,
            ),
          ),
        ),
      ],
    );
  }
}

// ============================================================================
// HostStatusChip & Helpers
// ============================================================================

/// Afro-luxe status chip for listing / booking states.
class HostStatusChip extends StatelessWidget {
  const HostStatusChip({
    super.key,
    required this.label,
    this.tone = HostStatusTone.neutral,
    this.kind = HostStatusChipKind.raw,
  });

  final String label;
  final HostStatusTone tone;
  final HostStatusChipKind kind;

  @override
  Widget build(BuildContext context) {
    final Color bg;
    final Color fg;
    switch (tone) {
      case HostStatusTone.success:
        bg = AppColors.successBg;
        fg = AppColors.successText;
      case HostStatusTone.warning:
        bg = AppColors.warningBg;
        fg = AppColors.warningText;
      case HostStatusTone.critical:
        bg = AppColors.criticalBg;
        fg = AppColors.criticalText;
      case HostStatusTone.info:
        bg = AppColors.infoBg;
        fg = AppColors.infoText;
      case HostStatusTone.neutral:
        bg = AppColors.surfaceMuted;
        fg = AppColors.foregroundSecondary;
    }

    final String display = switch (kind) {
      HostStatusChipKind.booking => HostMessages.bookingStatusLabel(label),
      HostStatusChipKind.listing => HostMessages.listingStatusLabel(label),
      HostStatusChipKind.verification =>
        HostMessages.verificationLabel(label),
      HostStatusChipKind.raw => label,
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        display,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: AppTypography.caption.copyWith(
          color: fg,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

enum HostStatusTone { success, warning, critical, info, neutral }

enum HostStatusChipKind { raw, booking, listing, verification }

HostStatusTone toneForPropertyStatus(String status) {
  switch (status.toUpperCase()) {
    case 'PUBLISHED':
      return HostStatusTone.success;
    case 'DRAFT':
    case 'PENDING_REVIEW':
    case 'UNPUBLISHED':
      return HostStatusTone.warning;
    case 'SUSPENDED':
    case 'REJECTED':
    case 'ARCHIVED':
      return HostStatusTone.critical;
    default:
      return HostStatusTone.neutral;
  }
}

HostStatusTone toneForBookingStatus(String status) {
  switch (status.toUpperCase()) {
    case 'CONFIRMED':
      return HostStatusTone.success;
    case 'PENDING_HOST':
    case 'PAYMENT_PENDING':
      return HostStatusTone.warning;
    case 'CANCELLED':
    case 'EXPIRED':
      return HostStatusTone.critical;
    default:
      return HostStatusTone.neutral;
  }
}
