import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/constants/app_routes.dart';
import '../../core/host_messages.dart';
import '../../core/utils/formatters.dart';
import '../../core/utils/media_url.dart';
import '../../shared/widgets/editorial_chrome.dart';
import '../../shared/widgets/ile_empty_state.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import 'host_calendar_screen.dart';
import 'host_chrome.dart';
import 'host_discounts_screen.dart';
import 'host_nav.dart';
import 'host_reservations_screen.dart';

class HostPropertiesScreen extends StatefulWidget {
  const HostPropertiesScreen({super.key});

  @override
  State<HostPropertiesScreen> createState() => _HostPropertiesScreenState();
}

class _HostPropertiesScreenState extends State<HostPropertiesScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _properties = <Map<String, dynamic>>[];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final List<Map<String, dynamic>> rows =
          await context.read<IleApi>().getHostProperties();
      if (!mounted) return;
      setState(() {
        _properties = rows;
        _loading = false;
      });
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.message;
        _loading = false;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.toString();
        _loading = false;
      });
    }
  }

  Future<void> _runAction(String id, String value) async {
    final IleApi api = context.read<IleApi>();
    final ScaffoldMessengerState messenger = ScaffoldMessenger.of(context);
    try {
      switch (value) {
        case 'publish':
          await api.publishHostProperty(id);
        case 'unpublish':
          await api.unpublishHostProperty(id);
        case 'relist':
          await api.relistHostProperty(id);
        case 'archive':
          final bool? ok = await showDialog<bool>(
            context: context,
            builder: (BuildContext ctx) => AlertDialog(
              title: const Text('Archive listing?'),
              content: const Text(
                'This hides your listing from guests. Any past booking and payout history will remain in your records.',
              ),
              actions: <Widget>[
                TextButton(
                  onPressed: () => Navigator.pop(ctx, false),
                  child: const Text('Cancel'),
                ),
                TextButton(
                  onPressed: () => Navigator.pop(ctx, true),
                  child: const Text('Archive'),
                ),
              ],
            ),
          );
          if (ok != true) return;
          await api.archiveHostProperty(id, confirm: true);
        case 'edit':
          if (!mounted) return;
          await context.push(AppRoutes.hostPropertyEditPath(id));
          await _load();
          return;
        case 'media':
          if (!mounted) return;
          await context.push(AppRoutes.hostPropertyEditPath(id));
          await _load();
          return;
        case 'availability':
          if (!mounted) return;
          await Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => HostCalendarScreen(initialPropertyId: id),
            ),
          );
          return;
        case 'discounts':
          if (!mounted) return;
          String? title;
          for (final Map<String, dynamic> p in _properties) {
            if (p['id']?.toString() == id) {
              title = p['title']?.toString();
              break;
            }
          }
          await Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => HostDiscountsScreen(
                propertyId: id,
                propertyTitle: title,
              ),
            ),
          );
          return;
        case 'bookings':
          if (!mounted) return;
          await Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => const HostReservationsScreen(showBack: true),
            ),
          );
          return;
        case 'view':
          if (!mounted) return;
          await context.push(AppRoutes.hostPropertyDetailPath(id));
          await _load();
          return;
      }
      await _load();
    } on ApiException catch (err) {
      if (!mounted) return;
      messenger.showSnackBar(SnackBar(content: Text(err.message)));
    }
  }

  String _coverOf(Map<String, dynamic> p) {
    final String? cover = p['coverImage']?.toString();
    if (cover != null && cover.isNotEmpty) {
      return resolveMediaUrl(cover);
    }
    final List<dynamic> images = (p['images'] as List<dynamic>?) ?? <dynamic>[];
    if (images.isNotEmpty) return resolveMediaUrl(images.first.toString());
    return '';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: HostChromeAppBar(
        title: 'Properties',
        actions: <Widget>[
          HostChromeActionButton(
            tooltip: 'Create listing',
            onTap: () async {
              await context.push(AppRoutes.hostPropertyCreate);
              await _load();
            },
            child: const Icon(Icons.add_rounded, color: EditorialColors.ink, size: 20),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: IleLoadingIndicator())
          : _error != null
              ? IleErrorState(
                  title: 'Could not load listings',
                  message: _error!,
                  onRetry: _load,
                )
              : _properties.isEmpty
                  ? IleEmptyState(
                      title: 'No listings yet',
                      message:
                          'Create a listing after identity verification. Publish is allowed only when Ilé marks you verified.',
                      icon: Icons.apartment_outlined,
                      actionLabel: 'Create listing',
                      onAction: () =>
                          context.push(AppRoutes.hostPropertyCreate),
                    )
                  : ValueListenableBuilder<String?>(
                      valueListenable: HostNavController.instance.propertyFilter,
                      builder: (BuildContext context, String? currentFilter, _) {
                        final int activeCount = _properties
                            .where((p) =>
                                (p['status']?.toString() ?? '').toUpperCase() ==
                                'PUBLISHED')
                            .length;
                        final int draftCount = _properties
                            .where((p) =>
                                (p['status']?.toString() ?? '').toUpperCase() ==
                                'DRAFT')
                            .length;
                        final int unavailableCount = _properties.where((p) {
                          final String s =
                              (p['status']?.toString() ?? '').toUpperCase();
                          return s == 'SUSPENDED' ||
                              s == 'ARCHIVED' ||
                              s == 'UNPUBLISHED';
                        }).length;

                        final List<Map<String, dynamic>> displayList =
                            _properties.where((Map<String, dynamic> p) {
                          final String s =
                              (p['status']?.toString() ?? '').toUpperCase();
                          if (currentFilter == 'ACTIVE') {
                            return s == 'PUBLISHED';
                          }
                          if (currentFilter == 'DRAFT') {
                            return s == 'DRAFT';
                          }
                          if (currentFilter == 'UNAVAILABLE') {
                            return s == 'SUSPENDED' ||
                                s == 'ARCHIVED' ||
                                s == 'UNPUBLISHED';
                          }
                          return true;
                        }).toList();

                        return Column(
                          children: <Widget>[
                            Padding(
                              padding: const EdgeInsets.fromLTRB(
                                AppSpacing.screenHorizontal,
                                12,
                                AppSpacing.screenHorizontal,
                                6,
                              ),
                              child: SingleChildScrollView(
                                scrollDirection: Axis.horizontal,
                                child: Row(
                                  children: <Widget>[
                                    _FilterPill(
                                      label: 'All (${_properties.length})',
                                      isSelected: currentFilter == null ||
                                          currentFilter == 'ALL',
                                      onTap: () => HostNavController
                                          .instance.propertyFilter.value = null,
                                    ),
                                    const SizedBox(width: 8),
                                    _FilterPill(
                                      label: 'Active ($activeCount)',
                                      isSelected: currentFilter == 'ACTIVE',
                                      onTap: () => HostNavController
                                          .instance.propertyFilter.value = 'ACTIVE',
                                    ),
                                    const SizedBox(width: 8),
                                    _FilterPill(
                                      label: 'Drafts ($draftCount)',
                                      isSelected: currentFilter == 'DRAFT',
                                      onTap: () => HostNavController
                                          .instance.propertyFilter.value = 'DRAFT',
                                    ),
                                    const SizedBox(width: 8),
                                    _FilterPill(
                                      label: 'Unavailable ($unavailableCount)',
                                      isSelected: currentFilter == 'UNAVAILABLE',
                                      onTap: () => HostNavController
                                          .instance
                                          .propertyFilter
                                          .value = 'UNAVAILABLE',
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            Expanded(
                              child: displayList.isEmpty
                                  ? Center(
                                      child: Column(
                                        mainAxisSize: MainAxisSize.min,
                                        children: <Widget>[
                                          const Text(
                                            'No properties in this category',
                                            style: TextStyle(
                                              fontSize: 14,
                                              color: Color(0xFF6B7280),
                                            ),
                                          ),
                                          const SizedBox(height: 8),
                                          TextButton(
                                            onPressed: () => HostNavController
                                                .instance
                                                .propertyFilter
                                                .value = null,
                                            child: const Text('Show all'),
                                          ),
                                        ],
                                      ),
                                    )
                                  : RefreshIndicator(
                                      onRefresh: _load,
                                      child: ListView.separated(
                                        padding: EdgeInsets.fromLTRB(
                                          AppSpacing.screenHorizontal,
                                          AppSpacing.sm,
                                          AppSpacing.screenHorizontal,
                                          EditorialLayout.dockClearance(context) + 24,
                                        ),
                                        itemCount: displayList.length,
                                        separatorBuilder: (_, _) =>
                                            const SizedBox(height: AppSpacing.md),
                                        itemBuilder:
                                            (BuildContext context, int index) {
                                          final Map<String, dynamic> p =
                                              displayList[index];
                                          final String id =
                                              p['id']?.toString() ?? '';
                                          final String status =
                                              p['status']?.toString() ?? '';
                                          final int price =
                                              (p['hostBasePrice'] as num?)
                                                      ?.toInt() ??
                                                  (p['pricePerNight'] as num?)
                                                      ?.toInt() ??
                                                  0;
                                          final String cover = _coverOf(p);
                                          final String city =
                                              p['city']?.toString() ?? '';
                                          final String neighborhood =
                                              p['neighborhood']?.toString() ??
                                                  '';
                                          final String location = [
                                            if (neighborhood.isNotEmpty)
                                              neighborhood,
                                            if (city.isNotEmpty) city,
                                          ].join(', ');

                                          return Material(
                                            color: AppColors.surface,
                                            borderRadius:
                                                BorderRadius.circular(16),
                                            child: InkWell(
                                              borderRadius:
                                                  BorderRadius.circular(16),
                                              onTap: () =>
                                                  _runAction(id, 'view'),
                                              child: Padding(
                                                padding:
                                                    const EdgeInsets.all(12),
                                                child: Row(
                                                  crossAxisAlignment:
                                                      CrossAxisAlignment.start,
                                                  children: <Widget>[
                                                    ClipRRect(
                                                      borderRadius:
                                                          BorderRadius.circular(
                                                              12),
                                                      child: cover.isEmpty
                                                          ? Container(
                                                              width: 88,
                                                              height: 88,
                                                              color: AppColors
                                                                  .surfaceMuted,
                                                              child: const Icon(
                                                                Icons
                                                                    .apartment_outlined,
                                                                color: AppColors
                                                                    .foregroundSecondary,
                                                              ),
                                                            )
                                                          : Image.network(
                                                              cover,
                                                              width: 88,
                                                              height: 88,
                                                              fit: BoxFit.cover,
                                                              errorBuilder: (
                                                                _,
                                                                _,
                                                                _,
                                                              ) =>
                                                                  Container(
                                                                width: 88,
                                                                height: 88,
                                                                color: AppColors
                                                                    .surfaceMuted,
                                                                child:
                                                                    const Icon(
                                                                  Icons
                                                                      .image_not_supported_outlined,
                                                                  color: AppColors
                                                                      .foregroundSecondary,
                                                                ),
                                                              ),
                                                            ),
                                                    ),
                                                    const SizedBox(width: 14),
                                                    Expanded(
                                                      child: Column(
                                                        crossAxisAlignment:
                                                            CrossAxisAlignment
                                                                .start,
                                                        children: <Widget>[
                                                          Row(
                                                            children: <Widget>[
                                                              Expanded(
                                                                child: Text(
                                                                  p['title']
                                                                          ?.toString() ??
                                                                      'Untitled',
                                                                  style: AppTypography
                                                                      .bodyMedium
                                                                      .copyWith(
                                                                    fontWeight:
                                                                        FontWeight
                                                                            .w700,
                                                                  ),
                                                                  maxLines: 1,
                                                                  overflow:
                                                                      TextOverflow
                                                                          .ellipsis,
                                                                ),
                                                              ),
                                                              PopupMenuButton<
                                                                  String>(
                                                                icon:
                                                                    const Icon(
                                                                  Icons
                                                                      .more_vert_rounded,
                                                                  size: 20,
                                                                ),
                                                                onSelected:
                                                                    (String v) =>
                                                                        _runAction(
                                                                            id,
                                                                            v),
                                                                itemBuilder:
                                                                    (BuildContext
                                                                            _) =>
                                                                        <PopupMenuEntry<
                                                                            String>>[
                                                                  const PopupMenuItem(
                                                                    value:
                                                                        'view',
                                                                    child: Text(
                                                                        'View property'),
                                                                  ),
                                                                  const PopupMenuItem(
                                                                    value:
                                                                        'edit',
                                                                    child: Text(
                                                                        'Edit details'),
                                                                  ),
                                                                  const PopupMenuItem(
                                                                    value:
                                                                        'media',
                                                                    child: Text(
                                                                        'Manage photos'),
                                                                  ),
                                                                  const PopupMenuItem(
                                                                    value:
                                                                        'availability',
                                                                    child: Text(
                                                                        'Calendar & pricing'),
                                                                  ),
                                                                  const PopupMenuItem(
                                                                    value:
                                                                        'discounts',
                                                                    child: Text(
                                                                        'Discounts'),
                                                                  ),
                                                                  const PopupMenuItem(
                                                                    value:
                                                                        'bookings',
                                                                    child: Text(
                                                                        'Reservations'),
                                                                  ),
                                                                  if (status
                                                                          .toUpperCase() ==
                                                                      'PUBLISHED')
                                                                    const PopupMenuItem(
                                                                      value:
                                                                          'unpublish',
                                                                      child: Text(
                                                                          'Unpublish'),
                                                                    ),
                                                                  if (status
                                                                          .toUpperCase() ==
                                                                      'UNPUBLISHED')
                                                                    const PopupMenuItem(
                                                                      value:
                                                                          'publish',
                                                                      child: Text(
                                                                          'Publish'),
                                                                    ),
                                                                  const PopupMenuItem(
                                                                    value:
                                                                        'archive',
                                                                    child: Text(
                                                                        'Archive'),
                                                                  ),
                                                                ],
                                                              ),
                                                            ],
                                                          ),
                                                          const SizedBox(
                                                              height: 4),
                                                          Text(
                                                            location.isEmpty
                                                                ? 'Location pending'
                                                                : location,
                                                            style: AppTypography
                                                                .supporting
                                                                .copyWith(
                                                              color: AppColors
                                                                  .foregroundSecondary,
                                                            ),
                                                            maxLines: 1,
                                                            overflow:
                                                                TextOverflow
                                                                    .ellipsis,
                                                          ),
                                                          const SizedBox(
                                                              height: 8),
                                                          Text(
                                                            '₦${IleFormatters.formatInteger(price)} / night',
                                                            style: AppTypography
                                                                .body
                                                                .copyWith(
                                                              fontWeight:
                                                                  FontWeight
                                                                      .w600,
                                                              color: AppColors
                                                                  .emerald,
                                                            ),
                                                          ),
                                                          const SizedBox(
                                                              height: 8),
                                                          HostStatusChip(
                                                            kind:
                                                                HostStatusChipKind
                                                                    .listing,
                                                            label: status,
                                                            tone:
                                                                toneForPropertyStatus(
                                                                    status),
                                                          ),
                                                          if (status
                                                                  .toUpperCase() ==
                                                              'SUSPENDED')
                                                            Padding(
                                                              padding:
                                                                  const EdgeInsets
                                                                      .only(
                                                                top: 6,
                                                              ),
                                                              child: Text(
                                                                HostMessages
                                                                    .listingStatusLabel(
                                                                  status,
                                                                ),
                                                                style:
                                                                    AppTypography
                                                                        .caption
                                                                        .copyWith(
                                                                  color: AppColors
                                                                      .criticalText,
                                                                ),
                                                              ),
                                                            ),
                                                        ],
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                            ),
                                          );
                                        },
                                      ),
                                    ),
                            ),
                          ],
                        );
                      },
                    ),
    );
  }
}

class _FilterPill extends StatelessWidget {
  const _FilterPill({
    required this.label,
    required this.isSelected,
    required this.onTap,
  });

  final String label;
  final bool isSelected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: isSelected ? const Color(0xFF063B29) : const Color(0xFFF3F4F6),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: isSelected ? FontWeight.w600 : FontWeight.w500,
            color: isSelected ? Colors.white : const Color(0xFF4B5563),
          ),
        ),
      ),
    );
  }
}
