import { rupees } from '../../../core/utils/money';
import React from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { Haptics } from '../../../core/utils/haptics';
import type { FoodModel } from '../../../data/models/food_model';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { vegFilterProvider } from '../../home/viewmodels/veg_filter_provider';
import { FoodDetailSheet } from '../../restaurant/widgets/food_detail_sheet';
import { catalogRemoteDataSourceProvider } from '../../../di/catalog_providers';
import { restaurantRepositoryProvider } from '../../../di/restaurant_providers';
import { RouteNames } from '../../navigation/route_names';
import { cartViewModelProvider } from '../viewmodels/cart_viewmodel';
import { addFoodToCart } from '../utils/cart_restaurant_guard';
import { AsyncValue, FutureProvider, useProviderRef, useWatch } from '../../../core/state/riverpod';
import { router } from '../../../ui/router';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';

export const cartRecommendationsProvider = FutureProvider.family<FoodModel[], string>(async (ref, restaurantId) => {
  const repository = ref.watch(restaurantRepositoryProvider);
  if (restaurantId.length > 0) {
    const menuRes = await repository.getRestaurantMenu(restaurantId);
    if (menuRes.isSuccess && menuRes.data != null && menuRes.data.length > 0) {
      return menuRes.data;
    }
  }
  const popularRes = await repository.getPopularFoods();
  if (popularRes.isSuccess && popularRes.data != null) {
    return popularRes.data;
  }
  return [];
});

/// Every dish in the ₹99 store — the `switch99` feed at ₹99 or less, the
/// same rule the store itself uses.
export const store99FoodsProvider = FutureProvider<FoodModel[]>(async (ref) => {
  const foods: FoodModel[] = await ref.watch(catalogRemoteDataSourceProvider).getPublicFoods({
    zoneId: null, // by range, not zone
    promo: 'switch99',
    limit: 200,
  });
  return foods.filter((f) => f.price <= 99.0);
});

export interface CartRecommendationsSectionProps {
  restaurantId: string;
  /** Unused, as in the Dart widget (was a GlobalKey). */
  targetCartKey?: unknown;
}

export function CartRecommendationsSection({ restaurantId }: CartRecommendationsSectionProps) {
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const isVegOnly = useWatch(vegFilterProvider);
  const cart = useWatch(cartViewModelProvider);
  const inCart = new Set(cart.items.map((line) => line.food.id));

  // A ₹99 store cart (every item from the store) is offered only more ₹99
  // store dishes — this restaurant's first — never the full menu.
  const store99Async = useWatch(store99FoodsProvider);
  // Wait for the store's list rather than flash ordinary dishes first.
  if (store99Async.isLoading && !store99Async.hasValue) {
    return null;
  }
  const store99 = store99Async.value;
  const store99Ids = new Set((store99 ?? []).map((f) => f.id));
  const is99Cart = inCart.size > 0 && [...inCart].every((id) => store99Ids.has(id));
  if (is99Cart) {
    return (
      <RecommendationsBody
        recommendationsAsync={AsyncValue.data([
          ...store99!.filter((f) => f.restaurantId === restaurantId),
          ...store99!.filter((f) => f.restaurantId !== restaurantId),
        ])}
        restaurantId={restaurantId}
        is99Cart={is99Cart}
        isVegOnly={isVegOnly}
        inCart={inCart}
        isDark={isDark}
      />
    );
  }
  return (
    <MenuRecommendations
      restaurantId={restaurantId}
      is99Cart={is99Cart}
      isVegOnly={isVegOnly}
      inCart={inCart}
      isDark={isDark}
    />
  );
}

type BodyArgs = { restaurantId: string; is99Cart: boolean; isVegOnly: boolean; inCart: Set<string>; isDark: boolean };

/** `ref.watch(cartRecommendationsProvider(id))` — only subscribed for non-₹99 carts, like the Dart conditional watch. */
function MenuRecommendations(props: BodyArgs) {
  const recsFromMenu = useWatch(cartRecommendationsProvider(props.restaurantId));
  return <RecommendationsBody recommendationsAsync={recsFromMenu} {...props} />;
}

function RecommendationsBody({
  recommendationsAsync,
  restaurantId,
  is99Cart,
  isVegOnly,
  inCart,
  isDark,
}: BodyArgs & { recommendationsAsync: AsyncValue<FoodModel[]> }) {
  const palette = usePalette();
  return recommendationsAsync.when({
    data: (rawItems) => {
      if (rawItems.length === 0) return null;

      const displayItems = (isVegOnly ? rawItems.filter((f) => f.isVeg) : rawItems)
        .filter((f) => !inCart.has(f.id))
        .slice(0, 10);

      if (displayItems.length === 0) return null;

      return (
        <View style={{ alignSelf: 'stretch' }}>
          {/* Header Row: Sparkle Icon + Title "You might also like" & "View All >" */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Icon name="auto_awesome_rounded" size={16} color={palette.fg(AppColors.primary)} />
              <View style={{ width: 6 }} />
              <Text style={{ fontSize: 14.5, fontWeight: '900', color: palette.fg('#0F172A') }}>
                You might also like
              </Text>
            </View>
            <Pressable
              onPress={() => {
                Haptics.light();
                if (is99Cart) {
                  void router.push(RouteNames.store99);
                } else if (restaurantId.length > 0) {
                  void router.push(`${RouteNames.restaurantDetail}/${restaurantId}`);
                } else {
                  void router.push(RouteNames.search);
                }
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: palette.fg(AppColors.primary) }}>View All</Text>
                <View style={{ width: 2 }} />
                <Icon name="chevron_right_rounded" size={16} color={palette.fg(AppColors.primary)} />
              </View>
            </Pressable>
          </View>

          <View style={{ height: 10 }} />

          {/* Horizontal Scrollable Cards with full-width top image */}
          <View style={{ height: 148 }}>
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={displayItems}
              keyExtractor={(f) => f.id}
              ItemSeparatorComponent={() => <View style={{ width: 10 }} />}
              renderItem={({ item }) => <RecommendationCardItem food={item} isDark={isDark} />}
              style={{ overflow: 'visible' }}
            />
          </View>
        </View>
      );
    },
    loading: () => null,
    error: () => null,
  });
}

function RecommendationCardItem({ food, isDark }: { food: FoodModel; isDark: boolean }) {
  const palette = usePalette();
  const ref = useProviderRef();
  const isBestseller = food.isPopular;

  return (
    <Pressable
      onPress={() => {
        Haptics.light();
        void FoodDetailSheet.show(food);
      }}
    >
      <View
        style={{
          width: 135,
          backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
          borderRadius: 12,
          borderWidth: 1,
          borderColor: palette.line('#E2E8F0'),
          shadowColor: '#000',
          shadowOpacity: 0.03,
          shadowRadius: 2,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        }}
      >
        {/* Full-width top image */}
        <View style={{ width: 133, height: 82, borderTopLeftRadius: 11, borderTopRightRadius: 11, overflow: 'hidden' }}>
          <SmartImage url={food.imageUrl} category={ImageCategory.food} width={135} height={82} />
        </View>

        {/* Details area below image */}
        <View style={{ paddingHorizontal: 7, paddingVertical: 6 }}>
          <Text
            numberOfLines={1}
            style={{ fontSize: 11, fontWeight: '800', color: isDark ? Colors.white : palette.fg('#0F172A') }}
          >
            {food.name}
          </Text>
          <View style={{ height: 2 }} />
          {isBestseller ? (
            <View
              style={{
                alignSelf: 'flex-start',
                marginBottom: 3,
                paddingHorizontal: 4,
                paddingVertical: 1,
                backgroundColor: palette.bg('#E0F2FE'),
                borderRadius: 4,
              }}
            >
              <Text style={{ fontSize: 7.5, fontWeight: '800', color: palette.fg('#0284C7') }}>Bestseller</Text>
            </View>
          ) : (
            <View style={{ height: 2 }} />
          )}

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontSize: 11.5, fontWeight: '900', color: isDark ? Colors.white : palette.fg('#0F172A') }}>
              {rupees(food.price)}
            </Text>

            {/* ADD + Button */}
            <Pressable
              onPress={() => {
                Haptics.medium();
                if (food.variants.length > 0) {
                  void FoodDetailSheet.show(food);
                } else {
                  // Guarded: these are suggestions, and a suggestion
                  // from another restaurant must still ask before it
                  // replaces the cart.
                  void addFoodToCart(food, { ref });
                }
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 7,
                  paddingVertical: 2.5,
                  backgroundColor: palette.bg(Colors.white),
                  borderRadius: 6,
                  borderWidth: 1.1,
                  borderColor: palette.line(AppColors.primary),
                }}
              >
                <Text style={{ fontSize: 8.5, fontWeight: '900', color: palette.fg(AppColors.primary) }}>ADD</Text>
                <View style={{ width: 1 }} />
                <Icon name="add" size={9} color={palette.fg(AppColors.primary)} />
              </View>
            </Pressable>
          </View>
        </View>
      </View>
    </Pressable>
  );
}
