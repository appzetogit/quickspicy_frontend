import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { router } from '../../ui/router';
import { h, r, sp, w } from '../../ui/screen_util';
import { useProviderRef, useWatch } from '../../core/state/riverpod';
import { Haptics } from '../../core/utils/haptics';
import type { RestaurantModel } from '../../data/models/restaurant_model';
import { AppColors, Colors, usePalette } from '../branding/app_colors';
import { useAppTheme } from '../branding/app_theme';
import { AppRefreshIndicator } from '../common_widgets/app_refresh_indicator';
import { EmptyStateWidget } from '../common_widgets/empty_state_widget';
import { SkeletonRestaurantList } from '../common_widgets/skeleton_loading';
import { ImageCategory, SmartImage } from '../common_widgets/smart_image';
import { homeViewModelProvider } from '../home/viewmodels/home_viewmodel';
import { vegFilterProvider } from '../home/viewmodels/veg_filter_provider';
import { RouteNames } from '../navigation/route_names';
import { FavoritesState, favoritesViewModelProvider } from './viewmodels/favorites_viewmodel';

/** Dart's double.toString(): 4.0 → "4.0", 4.25 → "4.25". */
function dartDouble(v: number): string {
  return Number.isInteger(v) ? v.toFixed(1) : String(v);
}

/** Favorites Screen showing saved restaurants. */
export function FavoritesScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondaryColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  const nearbyRestaurants: RestaurantModel[] = useWatch(homeViewModelProvider).nearbyRestaurants.value ?? [];
  const favoritesAsync = useWatch(favoritesViewModelProvider);
  const isVegOnly = useWatch(vegFilterProvider);

  if (favoritesAsync.isLoading && !favoritesAsync.hasValue) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor, paddingTop: insets.top }}>
        <View style={{ padding: 20, flex: 1 }}>
          <SkeletonRestaurantList count={3} />
        </View>
      </View>
    );
  }

  const favState = favoritesAsync.value ?? new FavoritesState();

  // Combine restaurants from nearby + backend favorites
  const restaurantMap = new Map<string, RestaurantModel>();
  for (const rr of nearbyRestaurants) restaurantMap.set(rr.id, rr);
  for (const rr of favState.restaurants) restaurantMap.set(rr.id, rr);

  let favRestaurants = [...restaurantMap.values()].filter((rr) => favState.restaurantIds.has(rr.id));
  if (isVegOnly) favRestaurants = favRestaurants.filter((rr) => rr.isPureVeg);

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {router.canPop() && (
        <Pressable onPress={() => router.pop()} hitSlop={12} style={{ marginRight: w(12) }}>
          <Icon name="arrow_back_rounded" color={textColor} size={24} />
        </Pressable>
      )}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: sp(26), fontWeight: '700', color: textColor }}>Favorites</Text>
        <View style={{ height: 2 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ fontSize: sp(13), color: secondaryColor }}>Your saved restaurants</Text>
          <View style={{ width: 6 }} />
          <Icon name="favorite_rounded" color={AppColors.primary} size={14} />
          <View style={{ width: 3 }} />
          <Text style={{ fontSize: sp(13), fontWeight: '700', color: AppColors.primary }}>{`${favRestaurants.length}`}</Text>
        </View>
      </View>
    </View>
  );

  const promoBanner = (
    <View
      style={{
        padding: 16,
        backgroundColor: isDark ? AppColors.cardDark : AppColors.primaryTintStrong,
        borderRadius: r(16),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: w(40),
          height: h(40),
          backgroundColor: Colors.white,
          borderRadius: 999,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="favorite_rounded" color={AppColors.primary} size={20} />
      </View>
      <View style={{ width: w(12) }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: sp(14), fontWeight: '700', color: textColor }}>Quick re-orders made easy</Text>
        <View style={{ height: h(2) }} />
        <Text style={{ fontSize: sp(12), color: AppColors.textSecondaryLight }}>Everything you love, all in one place.</Text>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View style={{ paddingLeft: 20, paddingTop: 12, paddingRight: 20, paddingBottom: 12 }}>{header}</View>
      <View style={{ flex: 1 }}>
        {favRestaurants.length === 0 ? (
          <EmptyStateWidget
            title="No favorite restaurants"
            subtitle="Tap the heart on any restaurant to save it here for quick access later."
            icon="favorite_border_rounded"
          />
        ) : (
          <AppRefreshIndicator
            onRefresh={async () => {
              ref.invalidate(favoritesViewModelProvider);
              await ref.read(favoritesViewModelProvider.future);
            }}
          >
            <ScrollView alwaysBounceVertical contentContainerStyle={{ paddingLeft: 20, paddingRight: 20, paddingBottom: 24 }}>
              {promoBanner}
              <View style={{ height: 20 }} />
              {favRestaurants.map((restaurant) => (
                <FavoriteRestaurantCard
                  key={restaurant.id}
                  restaurant={restaurant}
                  isDark={isDark}
                  onToggleFavorite={() => {
                    Haptics.medium();
                    void ref.read(favoritesViewModelProvider.notifier).toggle(restaurant.id, restaurant);
                  }}
                />
              ))}
            </ScrollView>
          </AppRefreshIndicator>
        )}
      </View>
    </View>
  );
}

function FavoriteRestaurantCard({
  restaurant,
  isDark,
  onToggleFavorite,
}: {
  restaurant: RestaurantModel;
  isDark: boolean;
  onToggleFavorite: () => void;
}) {
  const palette = usePalette();
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondaryColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const isOpen = restaurant.isOpen;

  const card = (
    <View
      style={[
        {
          marginBottom: 16,
          backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
          borderRadius: r(16),
        },
        !isDark && {
          shadowColor: '#000',
          shadowOpacity: 0.078,
          shadowRadius: 5,
          shadowOffset: { width: 0, height: 2 },
          elevation: 3,
        },
      ]}
    >
      <Pressable
        disabled={!isOpen}
        onPress={() => {
          Haptics.light();
          void router.push(`${RouteNames.restaurantDetail}/${restaurant.id}`, restaurant);
        }}
        style={{ borderRadius: r(16) }}
      >
        <View>
          <View style={{ borderTopLeftRadius: r(16), borderTopRightRadius: r(16), overflow: 'hidden' }}>
            <SmartImage
              url={restaurant.imageUrl}
              category={ImageCategory.restaurant}
              height={h(140)}
              width={Infinity}
              fit="cover"
            />
          </View>
          <Pressable
            disabled={!isOpen}
            onPress={onToggleFavorite}
            style={{ position: 'absolute', top: 10, right: 10 }}
          >
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: palette.bg(Colors.white),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="favorite_rounded" color={AppColors.primary} size={20} />
            </View>
          </Pressable>
        </View>
        <View style={{ padding: 14, flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: sp(16), fontWeight: '700', color: textColor }}>{restaurant.name}</Text>
            <View style={{ height: h(4) }} />
            <Text style={{ fontSize: sp(12), color: secondaryColor }}>{restaurant.tags.join(' • ')}</Text>
          </View>
          {/* No rating yet: no chip, rather than a made-up 0.0★. */}
          {restaurant.rating > 0 && (
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 4,
              backgroundColor: Colors.green700,
              borderRadius: 8,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Text style={{ color: Colors.white, fontSize: sp(12), fontWeight: '700' }}>{dartDouble(restaurant.rating)}</Text>
            <View style={{ width: 2 }} />
            <Icon name="star_rounded" color={Colors.white} size={14} />
            {restaurant.ratingCountLabel.length > 0 && (
              <Text style={{ marginLeft: 3, color: Colors.white, fontSize: sp(10.5), fontWeight: '600' }}>
                {restaurant.ratingCountLabel}
              </Text>
            )}
          </View>
          )}
        </View>
      </Pressable>
    </View>
  );

  if (!isOpen) {
    return (
      <View pointerEvents="none" style={{ filter: [{ grayscale: 1 }] } as any}>
        {/* RN: ColorFilter.matrix(greyscale) → CSS grayscale filter (Android, new arch). */}
        {card}
      </View>
    );
  }
  return card;
}
