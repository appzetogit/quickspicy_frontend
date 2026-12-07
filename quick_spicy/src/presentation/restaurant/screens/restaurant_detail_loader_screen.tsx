import React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWatch } from '../../../core/state/riverpod';
import { restaurantByIdProvider } from '../../../di/catalog_providers';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { router } from '../../../ui/router';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { SkeletonRestaurantList } from '../../common_widgets/skeleton_loading';
import { RouteNames } from '../../navigation/route_names';
import { RestaurantScreen } from './restaurant_screen';

export interface RestaurantDetailLoaderScreenProps {
  restaurantId: string;
}

/**
 * Resolves a restaurant from an id and shows its page.
 *
 * In-app navigation passes the already-loaded [RestaurantModel] via `extra`,
 * but a shared link carries nothing but an id — and the restaurant route used
 * to cast `extra` unconditionally, so arriving without one threw. This is the
 * same loader pattern the dish route already uses.
 */
export function RestaurantDetailLoaderScreen({ restaurantId }: RestaurantDetailLoaderScreenProps) {
  if (restaurantId.length === 0) {
    return <ErrorState message="Invalid restaurant link." />;
  }
  return <Loader restaurantId={restaurantId} />;
}

function Loader({ restaurantId }: RestaurantDetailLoaderScreenProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const restaurantAsync = useWatch(restaurantByIdProvider(restaurantId));

  return restaurantAsync.when({
    loading: () => (
      <View
        style={{
          flex: 1,
          backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#FAFAFA'),
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}
      >
        <View style={{ padding: 20 }}>
          <SkeletonRestaurantList count={3} />
        </View>
      </View>
    ),
    error: () => <ErrorState message="Unable to load restaurant. Link may be expired." />,
    data: (restaurant) => {
      if (restaurant == null) {
        return <ErrorState message="This restaurant is currently unavailable." />;
      }
      return <RestaurantScreen restaurant={restaurant} />;
    },
  });
}

function ErrorState({ message }: { message: string }) {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondaryTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  return (
    <View style={{ flex: 1, backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#FAFAFA') }}>
      {/* AppBar (transparent, leading back) */}
      <View style={{ paddingTop: insets.top, height: insets.top + 56, justifyContent: 'center', paddingHorizontal: 4 }}>
        <Pressable
          onPress={() => {
            if (router.canPop()) {
              router.pop();
            } else {
              router.go(RouteNames.home);
            }
          }}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="arrow_back" color={textColor} size={24} />
        </Pressable>
      </View>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 }}>
        <View
          style={{
            width: 80,
            height: 80,
            borderRadius: 40,
            backgroundColor: withAlpha(AppColors.primary, 0.1),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="storefront_rounded" color={AppColors.primary} size={40} />
        </View>
        <View style={{ height: 20 }} />
        <Text style={{ fontSize: 20, fontWeight: '700', color: textColor }}>Restaurant Not Found</Text>
        <View style={{ height: 8 }} />
        <Text style={{ fontSize: 14, color: secondaryTextColor, textAlign: 'center' }}>{message}</Text>
        <View style={{ height: 28 }} />
        <Pressable
          onPress={() => router.go(RouteNames.home)}
          style={{
            backgroundColor: AppColors.primary,
            paddingHorizontal: 24,
            paddingVertical: 12,
            borderRadius: 24,
            flexDirection: 'row',
            alignItems: 'center',
            elevation: 1,
          }}
        >
          <Icon name="home_rounded" size={18} color={Colors.white} />
          <View style={{ width: 8 }} />
          <Text style={{ fontWeight: '700', color: Colors.white, fontSize: 14 }}>GO TO HOME</Text>
        </Pressable>
      </View>
    </View>
  );
}
