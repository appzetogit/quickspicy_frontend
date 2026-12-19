/**
 * Port of lib/src/presentation/home/widgets/restaurant_card.dart.
 */
import React, { memo, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { NavigationContext } from '@react-navigation/native';
import {
  Animated,
  Dimensions,
  Easing as RNEasing,
  FlatList,
  Pressable,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import ReAnimated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

import { Haptics } from '../../../core/utils/haptics';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { SmartImage, ImageCategory } from '../../common_widgets/smart_image';
import { favoritesViewModelProvider } from '../../favorites/viewmodels/favorites_viewmodel';
import { RouteNames } from '../../navigation/route_names';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { router } from '../../../ui/router';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { h, r, sp, w } from '../../../ui/screen_util';

/** Flutter BoxShadow → RN shadow props (iOS shadow*, Android elevation). */
function boxShadow(color: string, blur: number, dx: number, dy: number): ViewStyle {
  const c = color.match(/rgba?\(([^)]+)\)/);
  const alpha = c ? parseFloat(c[1].split(',')[3] ?? '1') : 1;
  return {
    shadowColor: '#000000',
    shadowOpacity: alpha,
    shadowRadius: blur / 2,
    shadowOffset: { width: dx, height: dy },
    elevation: blur / 2,
  };
}

/**
 * Runs [advance] only when [view] is on the screen in front of the customer.
 * Every card used to animate all the time, even under another page, which kept
 * the app too busy to answer a tap or the back button.
 */
function useWhenVisible(view: React.RefObject<View>) {
  const navigation = useContext(NavigationContext);
  return useCallback(
    (advance: () => void) => {
      if (navigation != null && !navigation.isFocused()) return;
      view.current?.measureInWindow((_x, y, _width, height) => {
        if (height > 0 && y + height > 0 && y < Dimensions.get('window').height) advance();
      });
    },
    [navigation, view],
  );
}

export interface RestaurantCardProps {
  restaurant: RestaurantModel;
  index?: number;
}

export const RestaurantCard = memo(function RestaurantCard({ restaurant, index = 0 }: RestaurantCardProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const isDark = theme.isDark;
  // A few dishes that come with the list. Each card used to download its
  // restaurant's whole menu for these.
  const dishes = restaurant.previewDishes;
  const foodMenuUrls = dishes.map((d) => d.imageUrl);
  const modelMenuUrls = restaurant.menuImages.filter((url: string) => url.length > 0);
  const modelCoverUrls = restaurant.coverImages.filter((url: string) => url.length > 0);

  let imageSlides: string[];
  if (foodMenuUrls.length > 0) imageSlides = foodMenuUrls;
  else if (modelMenuUrls.length > 0) imageSlides = modelMenuUrls;
  else if (modelCoverUrls.length > 0) imageSlides = modelCoverUrls;
  else if (restaurant.imageUrl.length > 0) imageSlides = [restaurant.imageUrl];
  else imageSlides = [];


  const slideDishLabels = dishes.map((d) => d.name);
  const top3MenuItems = slideDishLabels.slice(0, 3);

  let displayTopItems: string[];
  if (top3MenuItems.length > 0) {
    displayTopItems = top3MenuItems;
  } else if (restaurant.featuredDishName != null) {
    displayTopItems = [
      restaurant.featuredDishName,
      ...(restaurant.tags.length > 0 ? [restaurant.tags[0]] : []),
    ];
  } else if (restaurant.tags.length > 0) {
    displayTopItems = restaurant.tags.slice(0, 3);
  } else {
    displayTopItems = [];
  }

  const isOpen: boolean = restaurant.isOpen;
  // In the zone but too far to deliver here: greyed out like a closed one, but
  // it still opens, so the customer can look at the menu.
  const outOfRange: boolean = !restaurant.isDeliverable;

  const radius = r(16);
  let cardWidget: React.ReactNode = (
    // Outer view carries the shadow; the inner one clips (Clip.antiAlias) —
    // iOS drops shadows on views with overflow hidden.
    <View
      style={[
        {
          marginLeft: w(12),
          marginRight: w(12),
          marginBottom: h(22),
          borderRadius: radius,
          backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
        },
        isDark ? null : boxShadow(AppColors.shadow1, 16, 0, 6),
      ]}
    >
      <View
        style={{
          borderRadius: radius,
          overflow: 'hidden',
          // The soft shadow alone left the card edge almost invisible against
          // the near-white feed background, so it carries a real border too.
          borderWidth: 1,
          borderColor: isDark ? AppColors.darkBorder : palette.line('#CBD5E1'),
        }}
      >
        <MediaCarousel
          restaurant={restaurant}
          restaurantId={restaurant.id}
          imageSlides={imageSlides}
          isOpen={isOpen}
          featuredDishName={restaurant.featuredDishName ?? dishes[0]?.name ?? null}
          topMenuItemNames={slideDishLabels.length > 0 ? slideDishLabels : displayTopItems}
        />
        <View style={{ paddingHorizontal: w(12), paddingVertical: h(6) }}>
          <RestaurantInfo
            restaurant={restaurant}
            isDark={isDark}
            topMenuItemNames={displayTopItems}
          />
        </View>
      </View>
    </View>
  );

  if (!isOpen || outOfRange) {
    // IgnorePointer + ColorFiltered(luminance matrix) → grayscale filter.
    // RN: `filter` is honoured on Android (new architecture); iOS shows colour.
    cardWidget = (
      <View pointerEvents="none" style={{ filter: [{ grayscale: 1 }] } as ViewStyle}>
        {cardWidget}
      </View>
    );
  }

  return (
    <EntranceAnimationWrapper index={index}>
      <Pressable
        disabled={!isOpen}
        onPress={
          isOpen
            ? () => {
                Haptics.light();
                void router.push(RouteNames.restaurantDetail, restaurant);
              }
            : undefined
        }
      >
        {cardWidget}
      </Pressable>
    </EntranceAnimationWrapper>
  );
});

// ---------------------------------------------------------------------------
// Entrance animation: fade 0→1, scale 0.97→1, slide up from 25% of own height,
// 500ms easeOutCubic, staggered by (index % 6) * 60ms.
// ---------------------------------------------------------------------------

function EntranceAnimationWrapper({ index, children }: { index: number; children: React.ReactNode }) {
  const t = useSharedValue(0);
  const height = useSharedValue(0);

  useEffect(() => {
    const delayMs = (index % 6) * 60;
    const anim = withTiming(1, { duration: 500, easing: Easing.out(Easing.cubic) });
    t.value = delayMs > 0 ? withDelay(delayMs, anim) : anim;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style = useAnimatedStyle(() => ({
    opacity: t.value,
    transform: [
      { translateY: (1 - t.value) * 0.25 * height.value },
      { scale: 0.97 + 0.03 * t.value },
    ],
  }));

  return (
    <ReAnimated.View style={style} onLayout={(e: LayoutChangeEvent) => (height.value = e.nativeEvent.layout.height)}>
      {children}
    </ReAnimated.View>
  );
}

// ---------------------------------------------------------------------------
// _RestaurantInfo
// ---------------------------------------------------------------------------

function InlineItem({ icon, label, color, flexible }: { icon: string; label: string; color: string; flexible?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: flexible ? 1 : 0 }}>
      <Icon name={icon} size={sp(12)} color={color} />
      <View style={{ width: w(3) }} />
      <Text numberOfLines={1} style={{ flexShrink: 1, color, fontSize: sp(11.5), fontWeight: '700' }}>
        {label}
      </Text>
    </View>
  );
}

function RestaurantInfo({
  restaurant,
  isDark,
  topMenuItemNames = [],
}: {
  restaurant: RestaurantModel;
  isDark: boolean;
  topMenuItemNames?: string[];
}) {
  const palette = usePalette();
  const titleColor = isDark ? Colors.white : '#0F172A';
  const secondaryColor = isDark ? '#94A3B8' : '#64748B';

  const locationLabel: string = restaurant.area;

  // Info line: delivery time only (no distance or price on the home card).
  const infoSpans: React.ReactNode[] = [];
  const spanStyle: TextStyle = { color: secondaryColor, fontWeight: '600', fontSize: sp(12) };

  if (restaurant.deliveryTime.length > 0) {
    infoSpans.push(<Icon key="clock" name="access_time_rounded" size={sp(13)} color={AppColors.primaryDeep} />);
    infoSpans.push(
      <Text key="time" style={spanStyle}>
        {` ${restaurant.deliveryTime}`}
      </Text>,
    );
  }

  // Distance and price are left off the home feed card by design.

  const cuisinesText =
    restaurant.tags.length > 0
      ? restaurant.tags.join('  •  ')
      : restaurant.restaurantTags.length > 0
        ? restaurant.restaurantTags.join('  •  ')
        : '';

  const mustTryItems =
    topMenuItemNames.length > 0
      ? topMenuItemNames
      : restaurant.featuredDishName != null
        ? [restaurant.featuredDishName]
        : [];

  return (
    <View>
      {/* 1. Restaurant name header row with green rating pill (top-right) */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text
          numberOfLines={1}
          style={{ flex: 1, fontSize: sp(16.5), fontWeight: '700', color: titleColor, letterSpacing: -0.2 }}
        >
          {restaurant.name}
        </Text>
        {/* The admin-set tag (Bestseller, Popular, ...). */}
        {restaurant.highlightBadgeLabel != null && (
          <>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: w(6),
                paddingVertical: h(3),
                backgroundColor: palette.bg(AppColors.primaryTint),
                borderRadius: r(8),
                borderColor: AppColors.primaryAlpha(0.25),
                borderWidth: 0.8,
              }}
            >
              <Icon
                name={restaurant.highlightBadge === 'bestseller' ? 'workspace_premium_rounded' : 'star_rounded'}
                size={sp(11)}
                color={palette.fg(AppColors.primaryDeepText)}
              />
              <View style={{ width: w(2) }} />
              <Text style={{ fontSize: sp(10), fontWeight: '800', color: palette.fg(AppColors.primaryDeepText) }}>
                {restaurant.highlightBadgeLabel}
              </Text>
            </View>
            <View style={{ width: w(6) }} />
          </>
        )}
        {restaurant.hasRating ? (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: w(8),
                paddingVertical: h(4),
                backgroundColor: palette.bg('#22C55E'),
                borderRadius: r(8),
              }}
            >
              <Icon name="star_rounded" color={Colors.white} size={sp(13)} />
              <View style={{ width: w(3) }} />
              <Text style={{ color: Colors.white, fontWeight: '700', fontSize: sp(12) }}>
                {restaurant.rating.toFixed(1)}
              </Text>
            </View>
            {restaurant.ratingCountLabel.length > 0 && (
              <Text style={{ marginLeft: w(4), fontSize: sp(11), fontWeight: '600', color: palette.fg('#64748B') }}>
                {restaurant.ratingCountLabel}
              </Text>
            )}
          </View>
        ) : (
          <View
            style={{
              paddingHorizontal: w(8),
              paddingVertical: h(4),
              backgroundColor: palette.bg(AppColors.primaryTint),
              borderRadius: r(8),
            }}
          >
            <Text style={{ color: palette.fg(AppColors.primaryDeepText), fontWeight: '800', fontSize: sp(11) }}>New</Text>
          </View>
        )}
      </View>

      {/* 1b. Live offers ticker — only when the restaurant actually has promotions. */}
      {restaurant.offerBadges.length > 0 && (
        <>
          <View style={{ height: h(6) }} />
          <AutoScrollingOffers
            offers={restaurant.offerBadges}
            prefix={<Icon name="local_offer_rounded" size={sp(12)} color={AppColors.primaryDeep} />}
            style={{ fontSize: sp(12), fontWeight: '700', color: AppColors.primaryDeep }}
          />
        </>
      )}

      <View style={{ height: h(3) }} />

      {/* 2. Delivery time / cost line & right-side inline location / status */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 14 }}>
            {infoSpans}
          </Text>
        </View>
        {locationLabel.length > 0 ? (
          <View style={{ flexShrink: 1 }}>
            <InlineItem icon="location_on_rounded" label={locationLabel} color={AppColors.primaryDeep} flexible />
          </View>
        ) : !restaurant.isOpen ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: w(10),
              paddingVertical: h(4),
              backgroundColor: isDark ? palette.bg('#3F1D24') : palette.bg('#FFF1F2'),
              borderRadius: r(16),
              borderColor: isDark ? palette.line('#881337') : palette.line('#FECDD3'),
              borderWidth: 1.0,
            }}
          >
            <Icon name="access_time_rounded" size={sp(12)} color={palette.fg('#E11D48')} />
            <View style={{ width: w(4) }} />
            <Text style={{ color: palette.fg('#E11D48'), fontSize: sp(11), fontWeight: '700' }}>
              Unavailable Delivery
            </Text>
          </View>
        ) : null}
      </View>

      <View style={{ height: h(3) }} />

      {/* 3. Cuisines line & right-aligned inline Pure Veg badge */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text numberOfLines={1} style={{ flex: 1, fontSize: sp(11.5), color: secondaryColor, fontWeight: '500' }}>
          {cuisinesText}
        </Text>
        {restaurant.isPureVeg && (
          <>
            <View style={{ width: w(8) }} />
            <InlineItem icon="eco_rounded" label="Pure Veg" color="#2E7D32" />
          </>
        )}
      </View>

      {/* 4. Temporarily closed / too far banner */}
      {(!restaurant.isOpen || !restaurant.isDeliverable) && (
        <>
          <View style={{ height: h(6) }} />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              paddingHorizontal: w(12),
              paddingVertical: h(8),
              backgroundColor: isDark ? AppColors.primaryTintDark : palette.bg(AppColors.primaryTint),
              borderRadius: r(12),
              borderColor: isDark ? AppColors.primaryTintDarkStrong : AppColors.primarySoft,
              borderWidth: 1.0,
            }}
          >
            <View style={{ paddingTop: h(2) }}>
              <Icon name="access_time_rounded" size={sp(15)} color={AppColors.primaryDeep} />
            </View>
            <View style={{ width: w(8) }} />
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: sp(11.5),
                  fontWeight: '700',
                  color: isDark ? AppColors.primarySoft : palette.fg(AppColors.primaryDeepText),
                }}
              >
                {!restaurant.isDeliverable ? 'Outside your delivery area' : 'Delivery is currently unavailable.'}
              </Text>
              <View style={{ height: h(1) }} />
              <Text
                style={{
                  fontSize: sp(10.5),
                  fontWeight: '500',
                  color: isDark ? AppColors.primarySoft : withAlpha(palette.fg(AppColors.primaryDeepText), 0.85),
                }}
              >
                {!restaurant.isDeliverable
                  ? (restaurant.notDeliverableReason ?? 'This restaurant does not deliver to your location.')
                  : restaurant.opensLabel.length > 0
                    ? restaurant.opensLabel
                    : 'It will accept orders once it reopens.'}
              </Text>
            </View>
          </View>
        </>
      )}

      {/* 5. Must Try / popular dish banner row */}
      {(topMenuItemNames.length > 0 || restaurant.featuredDishName != null) && (
        <>
          <View style={{ height: h(5) }} />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: w(10),
              paddingVertical: h(4),
              backgroundColor: isDark ? AppColors.primaryTintDark : palette.bg(AppColors.primaryTint),
              borderRadius: r(12),
              borderColor: isDark ? AppColors.primaryTintDarkStrong : AppColors.primarySoft,
              borderWidth: 0.8,
            }}
          >
            <Icon name="auto_awesome" size={sp(14)} color={AppColors.primaryDeep} />
            <View style={{ width: w(6) }} />
            <View style={{ flex: 1 }}>
              <PageUpTextTicker
                items={mustTryItems}
                prefix={
                  <Text style={{ fontSize: sp(11), fontWeight: '700', color: AppColors.primaryDeep }}>Must Try • </Text>
                }
                style={{ fontSize: sp(11.5), fontWeight: '600', color: titleColor }}
              />
            </View>
            <View style={{ width: w(6) }} />
            {!restaurant.isOpen ? (
              <View
                style={{
                  paddingHorizontal: w(10),
                  paddingVertical: h(5),
                  backgroundColor: isDark ? palette.bg('#334155') : palette.bg('#E2E8F0'),
                  borderRadius: r(8),
                }}
              >
                <Text
                  style={{
                    fontSize: sp(10.5),
                    fontWeight: '600',
                    color: isDark ? palette.fg('#94A3B8') : palette.fg('#64748B'),
                  }}
                >
                  Unavailable
                </Text>
              </View>
            ) : (
              <Pressable
                onPress={() => {
                  Haptics.medium();
                  void router.push(RouteNames.restaurantDetail, restaurant);
                }}
                style={({ pressed }) => [
                  {
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: w(10),
                    paddingVertical: h(4),
                    backgroundColor: palette.bg(Colors.white),
                    borderRadius: r(8),
                    borderColor: AppColors.primarySoft,
                    borderWidth: 0.8,
                    opacity: pressed ? 0.85 : 1,
                  },
                  boxShadow('rgba(0,0,0,0.05)', 2, 0, 1),
                ]}
              >
                <Icon name="add_rounded" size={sp(14)} color={AppColors.primaryDeep} />
                <View style={{ width: w(2) }} />
                <Text style={{ fontSize: sp(10.5), fontWeight: '700', color: AppColors.primaryDeep }}>Add</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// _MediaCarousel
// ---------------------------------------------------------------------------

function MediaCarousel({
  restaurant,
  restaurantId,
  imageSlides,
  isOpen,
  featuredPriceBadge = null,
  featuredDishName = null,
  topMenuItemNames = [],
  onPageChanged,
}: {
  restaurant?: RestaurantModel | null;
  restaurantId: string;
  imageSlides: string[];
  isOpen: boolean;
  featuredPriceBadge?: string | null;
  featuredDishName?: string | null;
  topMenuItemNames?: string[];
  onPageChanged?: (page: number) => void;
}) {
  const palette = usePalette();
  const ref = useProviderRef();
  const [currentPage, setCurrentPage] = useState(0);
  const [pageWidth, setPageWidth] = useState(0);

  const viewRef = useRef<View>(null);
  const whenVisible = useWhenVisible(viewRef);
  const listRef = useRef<FlatList<string>>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const inactivityRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const interactingRef = useRef(false);
  const mountedRef = useRef(true);
  const currentPageRef = useRef(0);
  const slideCountRef = useRef(imageSlides.length);
  const isOpenRef = useRef(isOpen);
  slideCountRef.current = imageSlides.length;
  isOpenRef.current = isOpen;

  const slideCount = imageSlides.length;

  // Heart bump: 1 → 1.35 → 0.9 → 1 (weights 40/30/30) over 300ms, easeOutCubic.
  const heart = useSharedValue(1);
  const heartStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(heart.value, [0, 0.4, 0.7, 1], [1, 1.35, 0.9, 1]) }],
  }));

  const stopTimers = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (inactivityRef.current) clearTimeout(inactivityRef.current);
    timerRef.current = undefined;
    inactivityRef.current = undefined;
  }, []);

  const startAutoSlideTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = undefined;
    if (slideCountRef.current <= 1 || !mountedRef.current || interactingRef.current || !isOpenRef.current) return;

    timerRef.current = setInterval(() => {
      if (!mountedRef.current || slideCountRef.current <= 1 || interactingRef.current || !isOpenRef.current) {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = undefined;
        return;
      }
      // RN: Flutter skipped the slide while the parent list was scrolling;
      // there is no ancestor-scroll query in RN, so the slide always runs.
      whenVisible(() => {
        if (interactingRef.current || slideCountRef.current <= 1) return;
        const nextPage = (currentPageRef.current + 1) % slideCountRef.current;
        // RN: scrollToIndex uses the platform's scroll animation (≈ Flutter's 450ms easeInOutCubic).
        listRef.current?.scrollToIndex({ index: nextPage, animated: true });
      });
    }, 2800);
  }, [whenVisible]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopTimers();
    };
  }, [stopTimers]);

  // initState + didUpdateWidget(slide count / isOpen changed).
  useEffect(() => {
    if (currentPageRef.current >= slideCount) {
      currentPageRef.current = 0;
      setCurrentPage(0);
    }
    if (slideCount > 1 && isOpen) startAutoSlideTimer();
    else stopTimers();
  }, [slideCount, isOpen, startAutoSlideTimer, stopTimers]);

  const onUserInteractionStart = () => {
    interactingRef.current = true;
    stopTimers();
  };

  const onUserInteractionEnd = () => {
    if (!interactingRef.current) return;
    interactingRef.current = false;
    if (inactivityRef.current) clearTimeout(inactivityRef.current);
    inactivityRef.current = setTimeout(() => {
      if (mountedRef.current && !interactingRef.current && slideCountRef.current > 1) startAutoSlideTimer();
    }, 3000);
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (pageWidth <= 0) return;
    // PageView reports the page once it passes the halfway mark.
    const page = Math.max(0, Math.min(slideCount - 1, Math.round(e.nativeEvent.contentOffset.x / pageWidth)));
    if (page !== currentPageRef.current) {
      currentPageRef.current = page;
      setCurrentPage(page);
      onPageChanged?.(page);
    }
  };

  const handleFavoriteTap = () => {
    Haptics.medium();
    heart.value = 0;
    heart.value = withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) });
    void ref.read(favoritesViewModelProvider.notifier).toggle(restaurantId, restaurant ?? undefined);
  };

  const isFavorite = useWatch(
    favoritesViewModelProvider.select((state) => state.value?.restaurantIds.has(restaurantId) ?? false),
  );

  const currentDishLabel: string | null =
    topMenuItemNames.length > 0
      ? topMenuItemNames[currentPage % topMenuItemNames.length]
      : featuredDishName != null
        ? `${featuredDishName}${featuredPriceBadge != null ? ` • ${featuredPriceBadge}` : ''}`
        : featuredPriceBadge;

  const opensLabel = restaurant?.opensLabel ?? '';

  return (
    <View ref={viewRef} collapsable={false} style={{ height: h(205) }} onLayout={(e) => setPageWidth(e.nativeEvent.layout.width)}>
      {/* 1. Cover / food image slides carousel */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
        {slideCount === 0 ? (
          <View style={{ flex: 1, backgroundColor: palette.bg('#F0F0F0') }} />
        ) : pageWidth > 0 ? (
          <FlatList
            ref={listRef}
            data={imageSlides}
            horizontal
            pagingEnabled
            initialNumToRender={1}
            maxToRenderPerBatch={1}
            windowSize={3}
            showsHorizontalScrollIndicator={false}
            keyExtractor={(_, i) => String(i)}
            getItemLayout={(_, i) => ({ length: pageWidth, offset: pageWidth * i, index: i })}
            onScroll={onScroll}
            scrollEventThrottle={16}
            onScrollBeginDrag={onUserInteractionStart}
            onMomentumScrollEnd={onUserInteractionEnd}
            onScrollEndDrag={() => {
              // A drag that doesn't fling has no momentum phase on Android.
              setTimeout(() => {
                if (interactingRef.current) onUserInteractionEnd();
              }, 600);
            }}
            renderItem={({ item }) => (
              <View style={{ width: pageWidth, height: '100%' }}>
                <SmartImage url={item} category={ImageCategory.restaurant} width={pageWidth} height={h(205)} />
              </View>
            )}
          />
        ) : null}
      </View>

      {/* 2. Dark gradient overlay for text contrast */}
      <LinearGradient
        pointerEvents="none"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        colors={[withAlpha(Colors.black, 0.25), 'rgba(0,0,0,0)', withAlpha(Colors.black, 0.4)]}
        locations={[0.0, 0.5, 1.0]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
      />

      {/* 3. Temporarily closed / too far badge overlay */}
      {(!isOpen || restaurant?.isDeliverable === false) && (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: withAlpha(palette.bg(Colors.black), 0.35),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View
            style={[
              {
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: w(18),
                paddingVertical: h(10),
                backgroundColor: palette.bg('rgba(24,24,27,0.863)'),
                borderRadius: r(22),
                borderColor: withAlpha(palette.line(Colors.white), 0.15),
                borderWidth: 1.0,
              },
              boxShadow('rgba(0,0,0,0.3)', 12, 0, 4),
            ]}
          >
            <Icon name="access_time_rounded" size={sp(26)} color={palette.fg('#F43F5E')} />
            <View style={{ width: w(10) }} />
            <View>
              <Text style={{ color: Colors.white, fontSize: sp(12.5), fontWeight: '800', letterSpacing: 0.6 }}>
                {isOpen ? 'TOO FAR TO DELIVER' : 'UNAVAILABLE DELIVERY'}
              </Text>
              <View style={{ height: h(1) }} />
              <Text style={{ color: palette.fg('#D4D4D8'), fontSize: sp(10.5), fontWeight: '500' }}>
                {isOpen
                  ? restaurant?.distanceKm != null
                    ? `${restaurant.distanceKm.toFixed(1)} km away`
                    : 'Outside your delivery area'
                  : opensLabel.length > 0
                    ? opensLabel
                    : 'Will reopen soon'}
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* 4. Synchronized top-left black tag (dish name & price) */}
      {currentDishLabel != null && currentDishLabel.length > 0 && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: h(12),
            left: w(12),
            right: w(12) + w(32) + w(8),
            flexDirection: 'row',
          }}
        >
          <View
            style={{
              flexShrink: 1,
              paddingHorizontal: w(10),
              paddingVertical: h(5),
              backgroundColor: withAlpha(palette.bg(Colors.black), 0.68),
              borderRadius: r(20),
            }}
          >
            <AnimatedSwitcher
              childKey={currentDishLabel}
              duration={300}
              mode={{ axis: 'y', inFrom: 0.3, outTo: 0.3 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Icon name="local_fire_department_rounded" size={sp(13)} color={AppColors.primary} />
                <View style={{ width: w(4) }} />
                <Text
                  numberOfLines={1}
                  style={{ flexShrink: 1, color: Colors.white, fontSize: sp(10.5), fontWeight: '600' }}
                >
                  {currentDishLabel}
                </Text>
              </View>
            </AnimatedSwitcher>
          </View>
        </View>
      )}

      {/* 5. Bookmark / favorite button (top-right) */}
      <Pressable
        onPress={handleFavoriteTap}
        style={[
          {
            position: 'absolute',
            top: h(12),
            right: w(12),
            width: w(32),
            height: h(32),
            borderRadius: Math.max(w(32), h(32)) / 2,
            backgroundColor: palette.bg(Colors.white),
            alignItems: 'center',
            justifyContent: 'center',
          },
          boxShadow('rgba(0,0,0,0.2)', 6, 0, 2),
        ]}
      >
        <ReAnimated.View style={heartStyle}>
          <Icon
            name={isFavorite ? 'favorite_rounded' : 'favorite_border_rounded'}
            size={sp(17)}
            color={isFavorite ? palette.fg('#FF4B72') : palette.fg(Colors.black54)}
          />
        </ReAnimated.View>
      </Pressable>

      {/* 6. Carousel dot indicators */}
      {slideCount > 1 && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            bottom: h(10),
            right: w(12),
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: w(6),
            paddingVertical: h(4),
            backgroundColor: withAlpha(palette.bg(Colors.black), 0.65),
            borderRadius: r(12),
          }}
        >
          {imageSlides.map((_, i) => (
            <Dot key={i} active={i === currentPage} />
          ))}
        </View>
      )}
    </View>
  );
}

function Dot({ active }: { active: boolean }) {
  const palette = usePalette();
  const width = useSharedValue(active ? w(14) : w(5));
  const progress = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    width.value = withTiming(active ? w(14) : w(5), { duration: 250, easing: Easing.linear });
    progress.value = withTiming(active ? 1 : 0, { duration: 250, easing: Easing.linear });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  const white = palette.bg(Colors.white);
  const style = useAnimatedStyle(() => ({ width: width.value, opacity: 0.5 + 0.5 * progress.value }));
  return (
    <ReAnimated.View
      style={[{ marginLeft: w(4), height: h(5), backgroundColor: white, borderRadius: r(3) }, style]}
    />
  );
}

// ---------------------------------------------------------------------------
// AnimatedSwitcher: the incoming child animates 0→1, outgoing children 1→0
// and are removed when done. Children stack, aligned centre-left.
// ---------------------------------------------------------------------------

interface SwitchMode {
  axis: 'x' | 'y';
  /** Offset (fraction of own size) the incoming child starts from. */
  inFrom: number;
  /** Offset (fraction of own size) the outgoing child moves toward. */
  outTo: number;
}

interface SwitchItem {
  key: string;
  node: React.ReactNode;
  value: Animated.Value;
}

function AnimatedSwitcher({
  childKey,
  children,
  duration,
  mode,
  inEasing = RNEasing.linear,
  outEasing = RNEasing.linear,
}: {
  childKey: string;
  children: React.ReactNode;
  duration: number;
  mode: SwitchMode;
  inEasing?: (t: number) => number;
  outEasing?: (t: number) => number;
}) {
  const [items, setItems] = useState<SwitchItem[]>(() => [
    // The first child shows without a transition, like AnimatedSwitcher.
    { key: childKey, node: children, value: new Animated.Value(1) },
  ]);

  useEffect(() => {
    setItems((prev) => {
      const current = prev[prev.length - 1];
      if (current && current.key === childKey) {
        // Same key: just refresh the content.
        return [...prev.slice(0, -1), { ...current, node: children }];
      }
      const incoming: SwitchItem = { key: childKey, node: children, value: new Animated.Value(0) };
      const outgoing = prev.filter((p) => p.key !== childKey);
      outgoing.forEach((o) => {
        Animated.timing(o.value, { toValue: 0, duration, easing: outEasing, useNativeDriver: true }).start(
          ({ finished }) => {
            if (finished) setItems((cur) => cur.filter((c) => c !== o));
          },
        );
      });
      Animated.timing(incoming.value, { toValue: 1, duration, easing: inEasing, useNativeDriver: true }).start();
      return [...outgoing, incoming];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childKey, children]);

  const currentKey = items[items.length - 1]?.key;
  return (
    <View style={{ justifyContent: 'center' }}>
      {items.map((it) => (
        <SwitchChild
          key={it.key}
          value={it.value}
          incoming={it.key === currentKey}
          mode={mode}
          absolute={it.key !== currentKey}
        >
          {it.node}
        </SwitchChild>
      ))}
    </View>
  );
}

function SwitchChild({
  value,
  incoming,
  mode,
  absolute,
  children,
}: {
  value: Animated.Value;
  incoming: boolean;
  mode: SwitchMode;
  absolute: boolean;
  children: React.ReactNode;
}) {
  const [size, setSize] = useState(0);
  const from = (incoming ? mode.inFrom : mode.outTo) * size;
  const translate = value.interpolate({ inputRange: [0, 1], outputRange: [from, 0] });
  const style: StyleProp<ViewStyle> = [
    absolute ? { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center' } : null,
    {
      opacity: value,
      transform: mode.axis === 'y' ? [{ translateY: translate }] : [{ translateX: translate }],
    },
  ];
  return (
    <Animated.View
      style={style}
      onLayout={(e) => {
        const l = e.nativeEvent.layout;
        const s = mode.axis === 'y' ? l.height : l.width;
        if (!absolute && s !== size) setSize(s);
      }}
    >
      {children}
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// PageUpTextTicker
// ---------------------------------------------------------------------------

/**
 * Animated ticker cycling through items using a vertical page-up transition
 * (old text slides up and exits top, new text arrives up from the bottom).
 */
export function PageUpTextTicker({
  items,
  style,
  prefix,
  interval = 2800,
  animationDuration = 400,
}: {
  items: string[];
  style: TextStyle;
  prefix?: React.ReactNode;
  interval?: number;
  animationDuration?: number;
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const lenRef = useRef(items.length);
  lenRef.current = items.length;
  const viewRef = useRef<View>(null);
  const whenVisible = useWhenVisible(viewRef);

  useEffect(() => {
    setCurrentIndex(0);
    if (items.length <= 1) return;
    const t = setInterval(() => {
      if (lenRef.current <= 1) {
        clearInterval(t);
        return;
      }
      whenVisible(() => setCurrentIndex((i) => (i + 1) % lenRef.current));
    }, interval);
    return () => clearInterval(t);
  }, [items.length, interval, whenVisible]);

  if (items.length === 0) return null;
  const currentText = items[currentIndex % items.length];

  return (
    <View ref={viewRef} collapsable={false}>
      <AnimatedSwitcher
        childKey={String(currentIndex)}
        duration={animationDuration}
        // Incoming from below (+1), outgoing toward the top (−1).
        mode={{ axis: 'y', inFrom: 1.0, outTo: -1.0 }}
        inEasing={RNEasing.out(RNEasing.cubic)}
        // Reverse of switchOutCurve easeInCubic, played 1→0.
        outEasing={RNEasing.out(RNEasing.cubic)}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {prefix != null && (
            <>
              {prefix}
              <View style={{ width: w(4) }} />
            </>
          )}
          <Text numberOfLines={1} style={[style, { flexShrink: 1 }]}>
            {currentText}
          </Text>
        </View>
      </AnimatedSwitcher>
    </View>
  );
}

// ---------------------------------------------------------------------------
// AutoScrollingOffers
// ---------------------------------------------------------------------------

/**
 * Live offers banner: an infinite right-to-left ticker over the restaurant's
 * real promotions (offerBadges verbatim; nothing when there are none).
 * Touching the row pauses the rotation; it resumes [resumeDelay] after the
 * finger lifts.
 */
export function AutoScrollingOffers({
  offers,
  style,
  prefix,
  interval = 3500,
  animationDuration = 450,
  resumeDelay = 5000,
}: {
  offers: string[];
  style: TextStyle;
  prefix?: React.ReactNode;
  interval?: number;
  animationDuration?: number;
  resumeDelay?: number;
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const resumeRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mountedRef = useRef(true);
  const lenRef = useRef(offers.length);
  lenRef.current = offers.length;
  const viewRef = useRef<View>(null);
  const whenVisible = useWhenVisible(viewRef);

  const startTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = undefined;
    if (lenRef.current <= 1) return;
    timerRef.current = setInterval(() => {
      if (!mountedRef.current || lenRef.current <= 1) {
        if (timerRef.current) clearInterval(timerRef.current);
        return;
      }
      whenVisible(() => setCurrentIndex((i) => (i + 1) % lenRef.current));
    }, interval);
  }, [interval, whenVisible]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (resumeRef.current) clearTimeout(resumeRef.current);
    };
  }, []);

  useEffect(() => {
    setCurrentIndex(0);
    startTimer();
  }, [offers.length, startTimer]);

  const pause = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (resumeRef.current) clearTimeout(resumeRef.current);
    timerRef.current = undefined;
  };

  const scheduleResume = () => {
    if (resumeRef.current) clearTimeout(resumeRef.current);
    if (lenRef.current <= 1) return;
    resumeRef.current = setTimeout(() => {
      if (mountedRef.current) startTimer();
    }, resumeDelay);
  };

  if (offers.length === 0) return null;
  const currentText = offers[currentIndex % offers.length];

  return (
    // Listener rather than a gesture recogniser: observes touches without
    // competing with the card's own tap (touch-capture returns false).
    <View
      ref={viewRef}
      collapsable={false}
      onStartShouldSetResponderCapture={() => {
        pause();
        return false;
      }}
      onTouchEnd={scheduleResume}
      onTouchCancel={scheduleResume}
    >
      <AnimatedSwitcher
        childKey={String(currentIndex)}
        duration={animationDuration}
        // Right-to-left: the new offer enters from the right, the old one leaves past the left.
        mode={{ axis: 'x', inFrom: 1.0, outTo: -1.0 }}
        inEasing={RNEasing.out(RNEasing.cubic)}
        outEasing={RNEasing.out(RNEasing.cubic)}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {prefix != null && (
            <>
              {prefix}
              <View style={{ width: w(4) }} />
            </>
          )}
          <Text numberOfLines={1} style={[style, { flexShrink: 1 }]}>
            {currentText}
          </Text>
        </View>
      </AnimatedSwitcher>
    </View>
  );
}
