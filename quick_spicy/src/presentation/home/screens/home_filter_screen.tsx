import React from 'react';
import { FlatList, Platform, Pressable, ScrollView, View, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { backOr } from '../../navigation/back_navigation';
import { Haptics } from '../../../core/utils/haptics';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { useAppRefreshControl } from '../../common_widgets/app_refresh_indicator';
import { SkeletonRestaurantList } from '../../common_widgets/skeleton_loading';
import { RouteNames } from '../../navigation/route_names';
import { homeViewModelProvider } from '../viewmodels/home_viewmodel';
import { nearYouViewModelProvider } from '../viewmodels/near_you_viewmodel';
import { nonVegFilterProvider, vegFilterProvider } from '../viewmodels/veg_filter_provider';
import { notePageScroll, RestaurantCard } from '../widgets/restaurant_card';
import { FutureProvider, useProviderRef, useWatch, type AsyncValue, type WidgetRef } from '../../../core/state/riverpod';
import { catalogRemoteDataSourceProvider } from '../../../di/catalog_providers';
import { UserLocation } from '../viewmodels/user_location_provider';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { router } from '../../../ui/router';
import { h, r, sp, w } from '../../../ui/screen_util';

/** Filter screen arguments passed when opening from quick filter pills. */
export class HomeFilterArgs {
  readonly title: string;
  readonly emptyMessage: string;
  /** Flutter icon name (e.g. 'restaurant_menu_rounded'). */
  readonly emptyIcon: string;
  readonly matches: (r: RestaurantModel) => boolean;
  /**
   * When set, the list is the restaurants serving an available dish matching
   * this search ("Biryani — See all restaurants"), not the home feed.
   */
  readonly searchQuery: string | null;
  /** When set, the restaurants with an available dish in this admin category. */
  readonly categoryId: string | null;

  constructor(p: {
    title: string;
    emptyMessage: string;
    matches: (r: RestaurantModel) => boolean;
    emptyIcon?: string;
    searchQuery?: string | null;
    categoryId?: string | null;
  }) {
    this.title = p.title;
    this.categoryId = p.categoryId ?? null;
    this.searchQuery = p.searchQuery ?? null;
    this.emptyMessage = p.emptyMessage;
    this.matches = p.matches;
    this.emptyIcon = p.emptyIcon ?? 'restaurant_menu_rounded';
  }
}

/** Material ElevatedButton's resting shadow (elevation 1). */
const buttonShadow: ViewStyle = Platform.select<ViewStyle>({
  ios: { shadowColor: '#000000', shadowOpacity: 0.2, shadowRadius: 1.5, shadowOffset: { width: 0, height: 1 } },
  default: { elevation: 1 },
});

export function HomeFilterScreen({ args }: { args: HomeFilterArgs }) {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondaryTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  const isNearYou = args.title.trim().toLowerCase() === 'near you';

  const refreshControl = useAppRefreshControl(async () => {
    if (args.searchQuery != null) {
      ref.invalidate(dishRestaurantsProvider(args.searchQuery));
    } else if (args.categoryId != null) {
      ref.invalidate(categoryRestaurantsProvider(args.categoryId));
    } else if (isNearYou) {
      await ref.read(nearYouViewModelProvider.notifier).loadNearbyRestaurants({ isRefresh: true });
    } else {
      await ref.read(homeViewModelProvider.notifier).loadHomeData({ isRefresh: true });
    }
  });

  const bodyProps = { args, wref: ref, textColor, secondaryTextColor, isNearYou, bottomInset: insets.bottom, refreshControl };

  return (
    <View style={{ flex: 1, backgroundColor: isDark ? AppColors.backgroundDark : palette.bg(AppColors.backgroundLight) }}>
      {/* AppBar(elevation: 0, centerTitle: true) */}
      <View
        style={{
          paddingTop: insets.top,
          backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
        }}
      >
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={() => backOr()}
            hitSlop={4}
            style={{ width: 48, height: 48, marginLeft: 4, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back_rounded" color={textColor} size={24} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 8 }}>
            <Text numberOfLines={1} style={{ color: textColor, fontWeight: '700', fontSize: sp(17) }}>
              {args.title}
            </Text>
          </View>
          <View style={{ width: 52 }} />
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {/* AppRefreshIndicator: the RefreshControl goes on whichever scrollable
            the state below renders. Select provider based on whether this is
            the dedicated Near You screen. */}
        {args.searchQuery != null ? (
          <SearchSource query={args.searchQuery}>{(a) => <Body {...bodyProps} restaurantsAsync={a} />}</SearchSource>
        ) : args.categoryId != null ? (
          <CategorySource categoryId={args.categoryId}>{(a) => <Body {...bodyProps} restaurantsAsync={a} />}</CategorySource>
        ) : isNearYou ? (
          <NearYouSource>{(a) => <Body {...bodyProps} restaurantsAsync={a} />}</NearYouSource>
        ) : (
          <HomeSource>{(a) => <Body {...bodyProps} restaurantsAsync={a} />}</HomeSource>
        )}
      </View>
    </View>
  );
}

type BodyProps = {
  args: HomeFilterArgs;
  wref: WidgetRef;
  textColor: string;
  secondaryTextColor: string;
  isNearYou: boolean;
  bottomInset: number;
  refreshControl: React.ReactElement;
  restaurantsAsync: AsyncValue<RestaurantModel[]>;
};

function NearYouSource({ children }: { children: (a: AsyncValue<RestaurantModel[]>) => React.ReactElement }) {
  return children(useWatch(nearYouViewModelProvider.select((s) => s.restaurants)));
}

/** Restaurants serving an available dish matching [query], open now and in reach. */
export const dishRestaurantsProvider = FutureProvider.family<RestaurantModel[], string>(async (ref, query) => {
  const here = UserLocation.discoveryPoint;
  return ref.watch(catalogRemoteDataSourceProvider).dishRestaurants(query, { lat: here?.lat, lng: here?.lng });
});

function SearchSource({ query, children }: { query: string; children: (a: AsyncValue<RestaurantModel[]>) => React.ReactElement }) {
  return children(useWatch(dishRestaurantsProvider(query)));
}

/** Restaurants in reach with an available dish in this category (matched by id, not name). */
export const categoryRestaurantsProvider = FutureProvider.family<RestaurantModel[], string>(async (ref, categoryId) => {
  const here = UserLocation.discoveryPoint;
  return ref.watch(catalogRemoteDataSourceProvider).categoryRestaurants(categoryId, { lat: here?.lat, lng: here?.lng });
});

function CategorySource({ categoryId, children }: { categoryId: string; children: (a: AsyncValue<RestaurantModel[]>) => React.ReactElement }) {
  const feed = useWatch(homeViewModelProvider.select((s) => s.nearbyRestaurants)).value ?? [];
  // The home feed's model is richer (offers, fees, timings); the dish card's is the fallback.
  return children(
    useWatch(categoryRestaurantsProvider(categoryId)).whenData((cards) =>
      cards.map((c) => feed.find((r) => r.id === c.id) ?? c),
    ),
  );
}

function HomeSource({ children }: { children: (a: AsyncValue<RestaurantModel[]>) => React.ReactElement }) {
  return children(useWatch(homeViewModelProvider.select((s) => s.nearbyRestaurants)));
}

/** restaurantsAsync.when(...) — the single scrollable child of the refresh indicator. */
function Body({ args, wref: ref, textColor, secondaryTextColor, isNearYou, bottomInset, refreshControl, restaurantsAsync }: BodyProps) {
  // Home's Veg mode carries into every "View All" list.
  const vegOnly = useWatch(vegFilterProvider);
  const nonVegOnly = useWatch(nonVegFilterProvider) && !vegOnly;
  return restaurantsAsync.when({
    loading: () => (
      <ScrollView refreshControl={refreshControl as any}>
        <View style={{ padding: r(20) }}>
          <SkeletonRestaurantList count={3} />
        </View>
      </ScrollView>
    ),
    error: () => (
      <ErrorState
        args={args}
        wref={ref}
        refreshControl={refreshControl}
        textColor={textColor}
        secondaryTextColor={secondaryTextColor}
        isNearYou={isNearYou}
      />
    ),
    data: (restaurants) => {
      // The category list is already the server's match; name matching would drop it.
      const matched = (isNearYou || args.categoryId != null ? restaurants : restaurants.filter(args.matches)).filter((r) => (vegOnly ? r.isPureVeg : nonVegOnly ? !r.isPureVeg : true));

      if (matched.length === 0) {
        return (
          <EmptyState
            args={args}
            wref={ref}
            refreshControl={refreshControl}
            textColor={textColor}
            secondaryTextColor={secondaryTextColor}
            isNearYou={isNearYou}
          />
        );
      }

      return (
        <FlatList
          refreshControl={refreshControl as any}
          contentContainerStyle={{ paddingTop: h(12), paddingBottom: h(28) + bottomInset }}
          data={matched}
          onScroll={notePageScroll}
          scrollEventThrottle={64}
          initialNumToRender={3}
          maxToRenderPerBatch={2}
          windowSize={7}
          keyExtractor={(item, i) => `${item.id}_${i}`}
          renderItem={({ item }) => <RestaurantCard restaurant={item} />}
        />
      );
    },
  });

}

/** Redesigned Empty State UI */
function EmptyState({
  args,
  wref: ref,
  refreshControl,
  textColor,
  secondaryTextColor,
  isNearYou,
}: {
  args: HomeFilterArgs;
  wref: WidgetRef;
  refreshControl: React.ReactElement;
  textColor: string;
  secondaryTextColor: string;
  isNearYou: boolean;
}) {
  return (
    <ScrollView refreshControl={refreshControl as any}>
      <View style={{ paddingHorizontal: w(32), paddingVertical: h(48), alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ height: h(20) }} />
        {/* Premium Gradient Illustration Avatar */}
        <LinearGradient
          colors={[withAlpha(AppColors.primary, 0.15), withAlpha(AppColors.primarySoft, 0.08)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ width: r(120), height: r(120), borderRadius: r(60), alignItems: 'center', justifyContent: 'center' }}
        >
          <View
            style={{
              width: r(80),
              height: r(80),
              borderRadius: r(40),
              backgroundColor: withAlpha(AppColors.primary, 0.2),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name={args.emptyIcon} color={AppColors.primary} size={sp(42)} />
          </View>
        </LinearGradient>
        <View style={{ height: h(28) }} />

        {/* Heading */}
        <Text
          style={{
            textAlign: 'center',
            fontSize: sp(20),
            fontWeight: '700',
            color: textColor,
            letterSpacing: -0.3,
          }}
        >
          {isNearYou ? 'No restaurants nearby' : args.title}
        </Text>
        <View style={{ height: h(12) }} />

        {/* Subtitle */}
        <Text
          style={{
            textAlign: 'center',
            fontSize: sp(13.5),
            color: secondaryTextColor,
            lineHeight: sp(13.5) * 1.45,
          }}
        >
          {isNearYou
            ? "We couldn't find any restaurants delivering to your current location. Try changing your delivery address or check back later."
            : args.emptyMessage}
        </Text>
        <View style={{ height: h(32) }} />

        {/* Primary Button: Change Address */}
        <Pressable
          onPress={() => {
            Haptics.light();
            void router.push(RouteNames.addAddress);
          }}
          style={({ pressed }) => ({
            width: '100%',
            height: h(50),
            borderRadius: r(16),
            backgroundColor: AppColors.primary,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 16,
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <Icon name="location_on_rounded" size={sp(20)} color={Colors.white} />
          <View style={{ width: 8 }} />
          <Text style={{ fontSize: sp(15), fontWeight: '700', color: Colors.white }}>Change Address</Text>
        </Pressable>
        <View style={{ height: h(14) }} />

        {/* Secondary Button: Refresh */}
        <Pressable
          onPress={() => {
            Haptics.light();
            if (args.categoryId != null) {
              ref.invalidate(categoryRestaurantsProvider(args.categoryId));
            } else if (args.searchQuery != null) {
              ref.invalidate(dishRestaurantsProvider(args.searchQuery));
            } else if (isNearYou) {
              void ref.read(nearYouViewModelProvider.notifier).loadNearbyRestaurants({ isRefresh: true });
            } else {
              void ref.read(homeViewModelProvider.notifier).loadHomeData({ isRefresh: true });
            }
          }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            paddingLeft: 12,
            paddingRight: 16,
            paddingVertical: 8,
            minHeight: 40,
            borderRadius: 20,
            backgroundColor: pressed ? withAlpha(AppColors.primary, 0.1) : 'transparent',
          })}
        >
          <Icon name="refresh_rounded" size={sp(18)} color={AppColors.primary} />
          <View style={{ width: 8 }} />
          <Text style={{ fontSize: sp(14), fontWeight: '600', color: AppColors.primary }}>Refresh</Text>
        </Pressable>
        <View style={{ height: h(20) }} />
      </View>
    </ScrollView>
  );
}

/** Friendly Error State UI */
function ErrorState({
  args,
  wref: ref,
  refreshControl,
  textColor,
  secondaryTextColor,
  isNearYou,
}: {
  args: HomeFilterArgs;
  wref: WidgetRef;
  refreshControl: React.ReactElement;
  textColor: string;
  secondaryTextColor: string;
  isNearYou: boolean;
}) {
  return (
    <ScrollView refreshControl={refreshControl as any}>
      <View style={{ paddingHorizontal: w(32), paddingVertical: h(48), alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ height: h(20) }} />
        <View
          style={{
            width: r(100),
            height: r(100),
            borderRadius: r(50),
            backgroundColor: withAlpha(Colors.redAccent, 0.1),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="wifi_off_rounded" color={Colors.redAccent} size={sp(46)} />
        </View>
        <View style={{ height: h(24) }} />
        <Text style={{ textAlign: 'center', fontSize: sp(19), fontWeight: '700', color: textColor }}>
          {args.searchQuery != null ? "Couldn't load restaurants" : "Couldn't load nearby restaurants"}
        </Text>
        <View style={{ height: h(10) }} />
        <Text
          style={{
            textAlign: 'center',
            fontSize: sp(13.5),
            color: secondaryTextColor,
            lineHeight: sp(13.5) * 1.4,
          }}
        >
          Please check your connection and location settings and try again.
        </Text>
        <View style={{ height: h(28) }} />
        <Pressable
          onPress={() => {
            Haptics.light();
            if (args.categoryId != null) {
              ref.invalidate(categoryRestaurantsProvider(args.categoryId));
            } else if (args.searchQuery != null) {
              ref.invalidate(dishRestaurantsProvider(args.searchQuery));
            } else if (isNearYou) {
              void ref.read(nearYouViewModelProvider.notifier).loadNearbyRestaurants({ isRefresh: true });
            } else {
              void ref.read(homeViewModelProvider.notifier).loadHomeData({ isRefresh: true });
            }
          }}
          style={({ pressed }) => [
            {
              backgroundColor: AppColors.primary,
              paddingHorizontal: w(32),
              paddingVertical: h(14),
              borderRadius: r(16),
              opacity: pressed ? 0.9 : 1,
            },
            buttonShadow,
          ]}
        >
          <Text style={{ fontSize: sp(14.5), fontWeight: '700', color: Colors.white }}>Try Again</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
