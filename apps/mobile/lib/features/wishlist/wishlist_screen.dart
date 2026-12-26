import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/constants/app_routes.dart';
import '../../core/models/property.dart';
import '../../core/state/wishlist_store.dart';
import '../../shared/widgets/editorial_chrome.dart';
import '../../shared/widgets/ile_empty_state.dart';
import '../../shared/widgets/skeleton/property_card_skeleton.dart';
import '../explore/widgets/marketplace_property_card.dart';

/// Saved stays. Signed-in accounts sync with /api/favourites.
class WishlistScreen extends StatelessWidget {
  const WishlistScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final WishlistStore store = context.watch<WishlistStore>();
    final List<IleProperty> items = store.items
        .where((IleProperty p) => p.pricePerNight > 0 || p.title != 'Saved stay')
        .toList();

    return Scaffold(
      backgroundColor: EditorialColors.background,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            const EditorialToolbar(title: 'Saved', explorePill: true),
            Expanded(
              child: !store.isLoaded
          ? ListView.builder(
              padding: EdgeInsets.fromLTRB(
                AppSpacing.screenHorizontal,
                AppSpacing.screenHorizontal,
                AppSpacing.screenHorizontal,
                EditorialLayout.dockClearance(context) + 24,
              ),
              itemCount: 3,
              itemBuilder: (_, _) => const Padding(
                padding: EdgeInsets.only(bottom: AppSpacing.lg),
                child: PropertyCardSkeleton(),
              ),
            )
          : items.isEmpty
              ? IleEmptyState(
                  title: 'No saved stays yet',
                  message:
                      'Tap the heart on any stay to save it here for your next trip.',
                  icon: Icons.favorite_border_rounded,
                  actionLabel: 'Explore stays',
                  onAction: () => context.go(AppRoutes.explore),
                )
              : ListView.builder(
                  padding: EdgeInsets.fromLTRB(
                    AppSpacing.screenHorizontal,
                    AppSpacing.screenHorizontal,
                    AppSpacing.screenHorizontal,
                    EditorialLayout.dockClearance(context) + 24,
                  ),
                  itemCount: items.length + 1,
                  itemBuilder: (BuildContext context, int index) {
                    if (index == 0) {
                      return Padding(
                        padding: const EdgeInsets.only(bottom: AppSpacing.md),
                        child: Text(
                          '${items.length} ${items.length == 1 ? 'stay' : 'stays'} saved',
                          style: AppTypography.caption,
                        ),
                      );
                    }
                    final IleProperty property = items[index - 1];
                    return Padding(
                      padding: const EdgeInsets.only(bottom: AppSpacing.xl),
                        child: MarketplacePropertyCard(
                        property: property,
                        heroScope: 'saved',
                        isWishListed: true,
                        onTap: () => context.push(
                          AppRoutes.propertyDetailsPath(
                            property.slug,
                            heroScope: 'saved',
                          ),
                        ),
                        onToggleWishlist: () => store.toggle(property),
                      ),
                    );
                  },
                ),
            ),
          ],
        ),
      ),
    );
  }
}
