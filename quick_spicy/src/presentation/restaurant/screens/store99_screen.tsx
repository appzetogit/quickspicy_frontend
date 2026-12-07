import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated as RNAnimated,
  FlatList,
  Pressable,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import Animated, {
  Easing,
  useAnimatedStyle,
  withTiming,
  type EntryExitAnimationFunction,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { FoodModel } from '../../../data/models/food_model';
import type { Store99Product } from '../../../domain/model/store99_product';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { router } from '../../../ui/router';
import { h, r, sp, w } from '../../../ui/screen_util';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { addFoodToCart } from '../../cart/utils/cart_restaurant_guard';
import { cartViewModelProvider, type CartState } from '../../cart/viewmodels/cart_viewmodel';
import { FloatingViewCartBar, type FloatingViewCartBarState } from '../../cart/widgets/floating_view_cart_bar';
import { useAppRefreshControl } from '../../common_widgets/app_refresh_indicator';
import { CollapsingHeader, CollapsingHeaderDelegate } from '../../common_widgets/collapsing_header_delegate';
import { SkeletonFoodItemCard } from '../../common_widgets/skeleton_loading';
import { ImageCategory, SmartImage, type BoxFit } from '../../common_widgets/smart_image';
import { vegFilterProvider } from '../../home/viewmodels/veg_filter_provider';
import { RouteNames } from '../../navigation/route_names';
import type { Store99State } from '../viewmodels/store99_state';
import { store99ViewModelProvider } from '../viewmodels/store99_viewmodel';
import { FoodDetailSheet } from '../widgets/food_detail_sheet';

// AnimatedSwitcher(200ms): scale + fade.
function switcher(inEasing: (t: number) => number, outEasing: (t: number) => number) {
  const enter: EntryExitAnimationFunction = () => {
    'worklet';
    const cfg = { duration: 200, easing: inEasing };
    return {
      initialValues: { opacity: 0, transform: [{ scale: 0 }] },
      animations: { opacity: withTiming(1, cfg), transform: [{ scale: withTiming(1, cfg) }] },
    };
  };
  const exit: EntryExitAnimationFunction = () => {
    'worklet';
    const cfg = { duration: 200, easing: outEasing };
    return {
      initialValues: { opacity: 1, transform: [{ scale: 1 }] },
      animations: { opacity: withTiming(0, cfg), transform: [{ scale: withTiming(0, cfg) }] },
    };
  };
  return { enter, exit };
}
const pillSwitch = switcher(Easing.out(Easing.back(1.70158)), Easing.in(Easing.ease));
const gridSwitch = switcher(Easing.linear, Easing.linear);

/** Dart's double.toString(): 4.0 → "4.0". */
function dartDouble(v: number): string {
  return Number.isInteger(v) ? v.toFixed(1) : String(v);
}

export interface Store99ScreenProps {
  /**
   * Upper price bound for the rail, from the Home "Items Under ₹X" cards.
   * Null shows the full ₹99 store. All three cards used to open this screen
   * with no argument, so "Items Under ₹29" listed ₹99 items.
   */
  maxPrice?: number | null;
}

/**
 * The 99 Store promo landing screen.
 *
 * Integrated with the app's core design system ([AppColors], theme-aware
 * Light/Dark modes, card elevations, typography, and micro-interactions).
 */
export function Store99Screen({ maxPrice }: Store99ScreenProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const isDark = theme.isDark;

  /** Price ceiling for this visit: the tapped card's bound, else the ₹99 store. */
  const _cap = maxPrice ?? 99.0;
  /** Label used in headings/empty states so they match the cap on screen. */
  const _capLabel = `₹${_cap.toFixed(0)}`;

  const cartBarKey = useRef<FloatingViewCartBarState>(null);

  // Flips once the sticky header has mostly collapsed, so the status bar
  // icon color can switch from light (over the banner) to dark (over the
  // plain background), mirroring Home's behavior.
  const [headerCollapsed, setHeaderCollapsed] = useState(false);

  // Sticky header geometry: the back/search icon row + cuisines block travel
  // together as one fixed-height block from their original (floating-over-
  // the-banner) position up to a pinned spot below the status bar — the
  // same mechanic Home uses for its search bar + categories.
  const _iconRowHeight = h(56);
  const _titleHeight = h(24);
  const _cuisinesRowHeight = h(96);
  const _blockInnerGap = h(10);
  const _stickyBlockHeight = _iconRowHeight + _blockInnerGap + _titleHeight + _blockInnerGap + _cuisinesRowHeight;
  const _bannerToBlockOverlap = h(20);
  const _collapsedTopPadding = h(8);
  const _shadowRoom = h(8);

  const storeState = useWatch(store99ViewModelProvider);
  const cartState = useWatch(cartViewModelProvider);
  const isVegOnly = useWatch(vegFilterProvider);

  // The header image has a fixed 1600x1000 intrinsic aspect ratio (see
  // bannerImage), so its rendered height is deterministic from the screen
  // width alone — no need to measure it after the fact.
  const topInset = insets.top;
  const bannerHeight = (screenWidth * 1000) / 1600;
  const expandedBlockTop = bannerHeight - _bannerToBlockOverlap;
  const collapsedBlockTop = topInset + _collapsedTopPadding;
  const expandedHeaderExtent = expandedBlockTop + _stickyBlockHeight + _shadowRoom;
  const collapsedHeaderExtent = collapsedBlockTop + _stickyBlockHeight + _shadowRoom;

  const scrollY = useRef(new RNAnimated.Value(0)).current;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const maxScrollExtent = contentSize.height - layoutMeasurement.height;
    if (contentOffset.y >= maxScrollExtent - 300) {
      void ref.read(store99ViewModelProvider.notifier).loadMoreProducts();
    }
    const headerRange = bannerHeight - _bannerToBlockOverlap - _collapsedTopPadding;
    const collapsed = contentOffset.y > headerRange * 0.7;
    if (collapsed !== headerCollapsed) setHeaderCollapsed(collapsed);
  };

  const refreshControl = useAppRefreshControl(async () => {
    await ref.read(store99ViewModelProvider.notifier).loadInitialData();
  });

  const _handleFirstAddToCart = async ({ food }: { imageKeyId: string; food: FoodModel }) => {
    Haptics.light();
    await addFoodToCart(food, { ref });
  };

  const _getQuantity = (c: CartState, productId: string): number => {
    for (const item of c.items) {
      if (item.food.id === productId) return item.quantity;
    }
    return 0;
  };

  const _getCartItemId = (c: CartState, productId: string): string | null => {
    for (const item of c.items) {
      if (item.food.id === productId) return item.id;
    }
    return null;
  };

  const _onProductTap = (product: Store99Product) => {
    Haptics.light();
    void FoodDetailSheet.show(product.toFoodModel());
  };

  const updateQty = (id: string, q: number) => {
    Haptics.light();
    ref.read(cartViewModelProvider.notifier).updateQuantity(id, q);
  };

  // ==================== SHARED WIDGET HELPERS ====================

  const vegIcon = (isVeg: boolean, size = 10) => {
    const color = isVeg ? '#2E8B57' : '#B33A3A';
    return (
      <View
        style={{
          width: sp(size),
          height: sp(size),
          borderWidth: 1,
          borderColor: color,
          borderRadius: r(2),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: sp(size * 0.4),
            height: sp(size * 0.4),
            backgroundColor: color,
            borderRadius: isVeg ? sp(size * 0.4) / 2 : 0,
          }}
        />
      </View>
    );
  };

  const priceTag = (price: number, fontSize = 11) => (
    <View
      style={{
        paddingHorizontal: w(6),
        paddingVertical: h(2),
        backgroundColor: withAlpha(AppColors.primary, 0.14),
        borderRadius: r(4),
      }}
    >
      <Text style={{ fontSize: sp(fontSize), fontWeight: '900', color: AppColors.primary }}>{`₹${price}`}</Text>
    </View>
  );

  const placeholderImage = ({
    assetPath,
    height,
    width,
    shape = 'rectangle',
    borderRadius,
    background = '#F5F5F5',
    border,
    fit = 'cover',
  }: {
    assetPath: string;
    fallbackIcon: string;
    height: number;
    width?: number;
    shape?: 'rectangle' | 'circle';
    borderRadius?: number;
    background?: string;
    border?: { color: string; width?: number };
    fit?: BoxFit;
  }) => {
    const style: ViewStyle = {
      height,
      width: width ?? '100%',
      backgroundColor: background,
      borderRadius: shape === 'circle' ? height / 2 : (borderRadius ?? 0),
      overflow: 'hidden',
      ...(border ? { borderWidth: border.width ?? 1, borderColor: border.color } : {}),
    };
    return (
      <View style={style}>
        <SmartImage url={assetPath} category={ImageCategory.food} fit={fit} width={width} height={height} />
      </View>
    );
  };

  // ==================== HEADER ====================

  const bannerImage = <BannerImage width={screenWidth} capLabel={_capLabel} />;

  const circleIconButton = ({ icon, onTap }: { icon: string; onTap: () => void }) => (
    <Pressable onPress={onTap}>
      <View
        style={{
          width: r(40),
          height: r(40),
          borderRadius: r(20),
          backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
          alignItems: 'center',
          justifyContent: 'center',
          ...(isDark ? {} : SHADOW1),
        }}
      >
        <Icon
          name={icon}
          color={isDark ? AppColors.textPrimaryDark : palette.fg(AppColors.textPrimaryLight)}
          size={sp(20)}
        />
      </View>
    </Pressable>
  );

  const searchBar = (
    <Pressable
      onPress={() => {
        Haptics.light();
        void router.push(RouteNames.search);
      }}
    >
      <View
        style={{
          height: r(40),
          paddingHorizontal: w(14),
          backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
          borderRadius: r(20),
          flexDirection: 'row',
          alignItems: 'center',
          ...(isDark ? {} : SHADOW1),
        }}
      >
        <Icon
          name="search"
          color={isDark ? AppColors.textSecondaryDark : palette.fg(AppColors.textSecondaryLight)}
          size={sp(20)}
        />
        <View style={{ width: w(8) }} />
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            color: isDark ? AppColors.textSecondaryDark : palette.fg(AppColors.textSecondaryLight),
            fontSize: sp(11.5),
            fontWeight: '400',
          }}
        >
          {"Search for '99 store' meals..."}
        </Text>
      </View>
    </Pressable>
  );

  const iconRow = (
    <View style={{ paddingHorizontal: w(12), flexDirection: 'row', alignItems: 'center', flex: 1 }}>
      {circleIconButton({
        icon: 'arrow_back',
        onTap: () => {
          Haptics.light();
          if (router.canPop()) {
            router.pop();
          } else {
            router.go(RouteNames.home);
          }
        },
      })}
      <View style={{ width: w(10) }} />
      <View style={{ flex: 1 }}>{searchBar}</View>
    </View>
  );

  // ==================== SECTIONS ====================

  const sectionTitle = (title: string) => (
    <View style={{ paddingHorizontal: w(20) }}>
      <Text
        style={{
          fontSize: sp(18),
          fontWeight: '700',
          color: isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight,
        }}
      >
        {title}
      </Text>
    </View>
  );

  const cuisines = (s: Store99State) => {
    const secondaryTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
    return (
      <View style={{ height: h(96) }}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={s.cuisines}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ paddingHorizontal: w(20) }}
          ItemSeparatorComponent={() => <View style={{ width: w(12) }} />}
          renderItem={({ item: cuisine }) => {
            const isSelected = cuisine.id === s.selectedCuisineId;
            return (
              <Pressable
                onPress={() => {
                  Haptics.light();
                  void ref.read(store99ViewModelProvider.notifier).selectCuisine(cuisine.id);
                }}
                style={{ alignItems: 'center', height: h(96) }}
              >
                <View
                  style={{
                    padding: r(3),
                    borderRadius: 999,
                    backgroundColor: isDark ? AppColors.cardDark : palette.bg(AppColors.surfaceLight),
                    borderWidth: isSelected ? 2 : 1,
                    borderColor: isSelected
                      ? AppColors.primary
                      : isDark
                        ? AppColors.borderDark
                        : palette.line(AppColors.borderLight),
                  }}
                >
                  <View>
                    {placeholderImage({
                      assetPath: cuisine.imagesPath,
                      fallbackIcon: 'restaurant',
                      height: r(64),
                      width: r(64),
                      shape: 'circle',
                      background: 'transparent',
                      fit: 'contain',
                    })}
                    {isSelected && (
                      <View
                        style={{
                          position: 'absolute',
                          top: -2,
                          right: -2,
                          padding: r(2),
                          backgroundColor: AppColors.primary,
                          borderRadius: 999,
                        }}
                      >
                        <Icon name="check" color={Colors.white} size={sp(10)} />
                      </View>
                    )}
                  </View>
                </View>
                <View style={{ height: h(4) }} />
                {/* Flexible so the label can never overflow the fixed row height. */}
                <Text
                  numberOfLines={1}
                  style={{
                    flexShrink: 1,
                    fontSize: sp(12),
                    fontWeight: '600',
                    color: isSelected ? AppColors.primary : secondaryTextColor,
                  }}
                >
                  {cuisine.label}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>
    );
  };

  const stickyBlock = (
    <View>
      <View style={{ height: _iconRowHeight }}>{iconRow}</View>
      <View style={{ height: _blockInnerGap }} />
      <View style={{ height: _titleHeight }}>{sectionTitle('Popular Cuisines')}</View>
      <View style={{ height: _blockInnerGap }} />
      <View style={{ height: _cuisinesRowHeight }}>{cuisines(storeState)}</View>
    </View>
  );

  const headerDelegate = new CollapsingHeaderDelegate({
    expandedExtent: expandedHeaderExtent,
    collapsedExtent: collapsedHeaderExtent,
    expandedBlockTop,
    collapsedBlockTop,
    blockHeight: _stickyBlockHeight,
    backdropColor: isDark ? AppColors.backgroundDark : AppColors.backgroundLight,
    bannerDriftUp: h(20),
    banner: bannerImage,
    stickyBlock,
  });

  // -------------------------------------------------------------------------

  const morphingQuantityButton = ({
    quantity,
    onAdd,
    onIncrement,
    onDecrement,
  }: {
    quantity: number;
    onAdd: () => void;
    onIncrement: (() => void) | null;
    onDecrement: (() => void) | null;
  }) => {
    const hasQty = quantity > 0;
    const height = r(28);
    return (
      <MorphBox
        width={hasQty ? w(68) : r(28)}
        borderColor={hasQty ? AppColors.primary : isDark ? AppColors.borderDark : AppColors.borderLight}
        borderWidth={hasQty ? 1.2 : 1.0}
        style={{
          height,
          backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
          borderRadius: height / 2,
          shadowColor: '#000',
          shadowOpacity: isDark ? 0.3 : 0.15,
          shadowRadius: 3,
          shadowOffset: { width: 0, height: 2 },
          elevation: 3,
        }}
      >
        {!hasQty ? (
          <Animated.View key="circle_plus" entering={pillSwitch.enter} exiting={pillSwitch.exit} style={{ flex: 1 }}>
            <Pressable onPress={onAdd} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="add" color={AppColors.primary} size={sp(18)} />
            </Pressable>
          </Animated.View>
        ) : (
          <Animated.View
            key="pill_stepper"
            entering={pillSwitch.enter}
            exiting={pillSwitch.exit}
            style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <Pressable onPress={onDecrement ?? undefined} disabled={onDecrement == null} style={{ paddingHorizontal: w(4) }}>
              <Icon name="remove" color={AppColors.primary} size={sp(14)} />
            </Pressable>
            <Text style={{ color: AppColors.primary, fontWeight: '900', fontSize: sp(12.5) }}>{`${quantity}`}</Text>
            <Pressable onPress={onIncrement ?? undefined} disabled={onIncrement == null} style={{ paddingHorizontal: w(4) }}>
              <Icon name="add" color={AppColors.primary} size={sp(14)} />
            </Pressable>
          </Animated.View>
        )}
      </MorphBox>
    );
  };

  const gridMorphingButton = ({
    quantity,
    onAdd,
    onIncrement,
    onDecrement,
  }: {
    quantity: number;
    onAdd: () => void;
    onIncrement: (() => void) | null;
    onDecrement: (() => void) | null;
  }) => {
    const hasQty = quantity > 0;
    return (
      <MorphBox
        paddingHorizontal={hasQty ? w(6) : w(14)}
        borderColor={hasQty ? AppColors.primary : isDark ? AppColors.borderDark : AppColors.borderLight}
        borderWidth={hasQty ? 1.2 : 1.0}
        style={{
          height: h(30),
          backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
          borderRadius: r(8),
          justifyContent: 'center',
          shadowColor: '#000',
          shadowOpacity: isDark ? 0.3 : 0.1,
          shadowRadius: 2,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        }}
      >
        {!hasQty ? (
          <Animated.View key="grid_add_btn" entering={gridSwitch.enter} exiting={gridSwitch.exit}>
            <Pressable onPress={onAdd} style={{ alignItems: 'center', justifyContent: 'center', height: '100%' }}>
              <Text style={{ color: AppColors.primary, fontSize: sp(12.5), fontWeight: '800' }}>ADD</Text>
            </Pressable>
          </Animated.View>
        ) : (
          <Animated.View
            key="grid_pill_stepper"
            entering={gridSwitch.enter}
            exiting={gridSwitch.exit}
            style={{ flexDirection: 'row', alignItems: 'center' }}
          >
            <Pressable
              onPress={onDecrement ?? undefined}
              disabled={onDecrement == null}
              style={{ paddingHorizontal: w(3), paddingVertical: h(2), borderRadius: r(6) }}
            >
              <Icon name="remove" color={AppColors.primary} size={sp(14)} />
            </Pressable>
            <View style={{ width: w(3) }} />
            <Text style={{ color: AppColors.primary, fontSize: sp(12.5), fontWeight: '900' }}>{`${quantity}`}</Text>
            <View style={{ width: w(3) }} />
            <Pressable
              onPress={onIncrement ?? undefined}
              disabled={onIncrement == null}
              style={{ paddingHorizontal: w(3), paddingVertical: h(2), borderRadius: r(6) }}
            >
              <Icon name="add" color={AppColors.primary} size={sp(14)} />
            </Pressable>
          </Animated.View>
        )}
      </MorphBox>
    );
  };

  const ratingChip = (dish: Store99Product, padH: number, padV: number) => (
    <View
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: padH,
        paddingVertical: padV,
        backgroundColor: withAlpha(AppColors.success, 0.12),
        borderRadius: r(4),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Icon name="star_rounded" color={AppColors.success} size={sp(11)} />
      <View style={{ width: w(2) }} />
      <Text style={{ fontSize: sp(10), color: AppColors.success, fontWeight: '700' }}>
        {`${dartDouble(dish.rating)} (${dish.ratingCount})`}
      </Text>
    </View>
  );

  const dishCard = (dish: Store99Product, c: CartState) => {
    const quantity = _getQuantity(c, dish.id);
    const cartItemId = _getCartItemId(c, dish.id);
    const textColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
    const secondaryColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

    return (
      <Pressable onPress={() => _onProductTap(dish)} style={{ width: w(120) }}>
        <View>
          {placeholderImage({
            assetPath: dish.imageUrl,
            fallbackIcon: 'fastfood',
            height: w(115),
            width: w(120),
            borderRadius: r(16),
            background: isDark ? AppColors.cardDark : '#F0F0F0',
          })}
          <View style={{ position: 'absolute', right: w(4), bottom: -h(8) }}>
            {morphingQuantityButton({
              quantity,
              onAdd: () => void _handleFirstAddToCart({ imageKeyId: `trend_${dish.id}`, food: dish.toFoodModel() }),
              onIncrement: cartItemId == null ? null : () => updateQty(cartItemId, quantity + 1),
              onDecrement: cartItemId == null ? null : () => updateQty(cartItemId, quantity - 1),
            })}
          </View>
        </View>
        <View style={{ height: h(12) }} />
        <View style={{ height: h(32) }}>
          <Text
            numberOfLines={2}
            style={{ fontSize: sp(12), fontWeight: '700', color: textColor, lineHeight: sp(12) * 1.2 }}
          >
            {/* WidgetSpan: veg mark inline before the name. */}
            <View style={{ paddingRight: w(4) }}>{vegIcon(dish.isVeg, 10)}</View>
            {dish.name}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {dish.originalPrice != null && (
            <>
              <Text style={{ fontSize: sp(11), color: secondaryColor, textDecorationLine: 'line-through' }}>
                {`₹${dish.originalPrice.toFixed(0)}`}
              </Text>
              <View style={{ width: w(6) }} />
            </>
          )}
          {priceTag(Math.trunc(dish.price), 11)}
        </View>
        <View style={{ height: h(8) }} />
        {/* A brand new dish reads as "0.0 (0)", which looks broken —
            show the chip only once it has been rated. */}
        {dish.ratingCount > 0 && ratingChip(dish, w(6), h(3))}
        <View style={{ height: h(8) }} />
        <View style={{ height: 1, backgroundColor: isDark ? AppColors.borderDark : palette.line(AppColors.borderLight) }} />
        <View style={{ height: h(6) }} />
        <Text numberOfLines={1} style={{ fontSize: sp(11), color: secondaryColor }}>
          {dish.restaurantName}
        </Text>
      </Pressable>
    );
  };

  const trendingDishes = (s: Store99State, c: CartState) => {
    const eligibleDishes = s.trendingDishes.filter((d) => d.price <= _cap);
    const list = isVegOnly ? eligibleDishes.filter((d) => d.isVeg) : eligibleDishes;
    if (list.length === 0) return null;
    return (
      <View style={{ height: h(252) }}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={list}
          keyExtractor={(d) => d.id}
          contentContainerStyle={{ paddingHorizontal: w(20), paddingBottom: h(8) }}
          ItemSeparatorComponent={() => <View style={{ width: w(14) }} />}
          renderItem={({ item }) => dishCard(item, c)}
        />
      </View>
    );
  };

  const brands = (s: Store99State) => {
    const secondaryTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
    return (
      <View style={{ height: h(90) }}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={s.brands}
          keyExtractor={(b) => b.id}
          contentContainerStyle={{ paddingHorizontal: w(20) }}
          ItemSeparatorComponent={() => <View style={{ width: w(20) }} />}
          renderItem={({ item: brand }) => (
            <View style={{ alignItems: 'center' }}>
              {placeholderImage({
                assetPath: brand.imageUrl,
                fallbackIcon: 'storefront',
                height: r(56),
                width: r(56),
                shape: 'circle',
                background: isDark ? AppColors.cardDark : '#F5F5F5',
                border: { color: isDark ? AppColors.borderDark : palette.line('#EEEEEE') },
              })}
              <View style={{ height: h(6) }} />
              <Text numberOfLines={1} style={{ fontSize: sp(11), color: secondaryTextColor }}>
                {brand.label}
              </Text>
            </View>
          )}
        />
      </View>
    );
  };

  const gridDishCard = (dish: Store99Product, c: CartState, cardWidth: number, cardHeight: number) => {
    const quantity = _getQuantity(c, dish.id);
    const cartItemId = _getCartItemId(c, dish.id);
    const textColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
    const secondaryColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

    return (
      <Pressable key={dish.id} onPress={() => _onProductTap(dish)}>
        <View
          style={{
            width: cardWidth,
            height: cardHeight,
            padding: r(8),
            backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
            borderRadius: r(16),
            ...(isDark
              ? { borderWidth: 1, borderColor: AppColors.borderDark }
              : {
                  shadowColor: '#000',
                  shadowOpacity: 0.078,
                  shadowRadius: 8,
                  shadowOffset: { width: 0, height: 6 },
                  elevation: 6,
                }),
          }}
        >
          <View style={{ borderRadius: r(12), overflow: 'hidden', height: h(120), width: '100%' }}>
            {placeholderImage({
              assetPath: dish.imageUrl,
              fallbackIcon: 'fastfood',
              height: h(120),
              background: isDark ? AppColors.surfaceDark : '#F0F0F0',
            })}
          </View>
          <View style={{ height: h(8) }} />
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <View style={{ paddingTop: h(2) }}>{vegIcon(dish.isVeg, 11)}</View>
            <View style={{ width: w(4) }} />
            <Text numberOfLines={1} style={{ flex: 1, fontSize: sp(13), fontWeight: '700', color: textColor }}>
              {dish.name}
            </Text>
          </View>
          <View style={{ height: h(4) }} />
          {/* A brand new dish reads as "0.0 (0)", which looks broken —
              show the chip only once it has been rated. */}
          {dish.ratingCount > 0 && ratingChip(dish, w(5), h(2))}
          <View style={{ flex: 1 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View>
              {dish.originalPrice != null && (
                <Text style={{ fontSize: sp(11), color: secondaryColor, textDecorationLine: 'line-through' }}>
                  {`₹${dish.originalPrice.toFixed(0)}`}
                </Text>
              )}
              {priceTag(Math.trunc(dish.price), 12)}
            </View>
            <View style={{ flex: 1 }} />
            {gridMorphingButton({
              quantity,
              onAdd: () => void _handleFirstAddToCart({ imageKeyId: `grid_${dish.id}`, food: dish.toFoodModel() }),
              onIncrement: cartItemId == null ? null : () => updateQty(cartItemId, quantity + 1),
              onDecrement: cartItemId == null ? null : () => updateQty(cartItemId, quantity - 1),
            })}
          </View>
          <View style={{ height: h(6) }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text numberOfLines={1} style={{ flex: 1, fontSize: sp(10.5), color: secondaryColor, fontWeight: '500' }}>
              {dish.restaurantName}
            </Text>
            <Text style={{ fontSize: sp(10.5), color: secondaryColor, fontWeight: '500' }}>{dish.deliveryTime}</Text>
          </View>
        </View>
      </Pressable>
    );
  };

  const exploreGrid = (s: Store99State, c: CartState) => {
    const eligibleExplore = s.exploreDishes.filter((d) => d.price <= _cap);
    const exploreList = isVegOnly ? eligibleExplore.filter((d) => d.isVeg) : eligibleExplore;

    if (exploreList.length === 0 && !s.isLoading) {
      const secondaryColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
      const primaryTextColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
      return (
        <View style={{ alignItems: 'center' }}>
          <View style={{ paddingVertical: h(48), paddingHorizontal: w(24), alignItems: 'center' }}>
            <View
              style={{
                width: r(64),
                height: r(64),
                borderRadius: r(32),
                backgroundColor: withAlpha(AppColors.primary, 0.1),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="local_offer_outlined" color={AppColors.primary} size={sp(32)} />
            </View>
            <View style={{ height: h(16) }} />
            <Text style={{ fontSize: sp(15), fontWeight: '700', color: primaryTextColor, textAlign: 'center' }}>
              {`No deals under ${_capLabel} right now.`}
            </Text>
            <View style={{ height: h(6) }} />
            <Text style={{ fontSize: sp(12), color: secondaryColor, lineHeight: sp(12) * 1.3, textAlign: 'center' }}>
              {`Check back soon for meals at ${_capLabel} or less.`}
            </Text>
          </View>
        </View>
      );
    }

    // SliverGridDelegateWithFixedCrossAxisCount(2, spacing 14.w / 18.h, aspect 0.61)
    const crossSpacing = w(14);
    const mainSpacing = h(18);
    const cardWidth = (screenWidth - w(20) * 2 - crossSpacing) / 2;
    const cardHeight = cardWidth / 0.61;
    const rows: Store99Product[][] = [];
    for (let i = 0; i < exploreList.length; i += 2) rows.push(exploreList.slice(i, i + 2));
    return (
      <View style={{ paddingHorizontal: w(20) }}>
        {rows.map((row, ri) => (
          <View key={ri} style={{ flexDirection: 'row', marginTop: ri === 0 ? 0 : mainSpacing }}>
            {row.map((dish, ci) => (
              <View key={dish.id} style={{ marginLeft: ci === 0 ? 0 : crossSpacing }}>
                {gridDishCard(dish, c, cardWidth, cardHeight)}
              </View>
            ))}
          </View>
        ))}
      </View>
    );
  };

  const background = isDark ? AppColors.backgroundDark : palette.bg(AppColors.backgroundLight);

  return (
    <View style={{ flex: 1, backgroundColor: background }}>
      <StatusBar style={headerCollapsed && !isDark ? 'dark' : 'light'} />
      <View style={{ flex: 1 }}>
        {storeState.isLoading && storeState.exploreDishes.length === 0 ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={AppColors.primary} size="large" />
          </View>
        ) : (
          <>
            <RNAnimated.ScrollView
              scrollEventThrottle={16}
              refreshControl={refreshControl}
              onScroll={RNAnimated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
                useNativeDriver: false,
                listener: onScroll,
              })}
              // Pinned header (SliverPersistentHeader) is drawn on top; the
              // content starts below its expanded extent.
              contentContainerStyle={{ paddingTop: headerDelegate.maxExtent, paddingBottom: h(120) }}
            >
              <View>
                <View style={{ height: h(24) - _shadowRoom }} />

                {/* Trending dishes */}
                {storeState.trendingDishes.length > 0 && (
                  <>
                    {sectionTitle('Dishes near you')}
                    <View style={{ height: h(14) }} />
                    {trendingDishes(storeState, cartState)}
                    <View style={{ height: cartState.items.length > 0 ? h(100) : h(30) }} />
                  </>
                )}

                {/* Top Brands */}
                {storeState.brands.length > 0 && (
                  <>
                    {sectionTitle('Top Brands')}
                    <View style={{ height: h(14) }} />
                    {brands(storeState)}
                    <View style={{ height: h(28) }} />
                  </>
                )}

                {/* Explore Grid */}
                {sectionTitle(`Explore ${_capLabel} Meals`)}
                <View style={{ height: h(14) }} />
                {exploreGrid(storeState, cartState)}

                {/* Pagination */}
                {storeState.isLoadingMore && (
                  <View style={{ paddingVertical: h(20), paddingHorizontal: w(20) }}>
                    <SkeletonFoodItemCard />
                  </View>
                )}

                <View style={{ height: h(20) }} />
              </View>
            </RNAnimated.ScrollView>

            {/* Hero banner + sticky back/search row & cuisines — the banner
                fades/collapses on scroll-up, and the icon row + cuisines block
                sticks to the top once pinned, exactly like Home. */}
            <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }} pointerEvents="box-none">
              <CollapsingHeader delegate={headerDelegate} shrinkOffset={scrollY} />
            </View>
          </>
        )}
      </View>

      {/* Floating View Cart Bar */}
      {cartState.items.length > 0 && (
        <FloatingViewCartBar
          ref={cartBarKey}
          bottomOffset={20.0 + insets.bottom}
          onTap={() => {
            Haptics.light();
            void router.push(RouteNames.cart);
          }}
        />
      )}
    </View>
  );
}

const SHADOW1: ViewStyle = {
  shadowColor: '#000',
  shadowOpacity: 0.078,
  shadowRadius: 5,
  shadowOffset: { width: 0, height: 3 },
  elevation: 4,
};

/** Image.asset('assets/images/new.webp') at 1600:1000, gradient on error. */
/**
 * The store's header banner: the brand gradient with the real price cap. It
 * used to be a bundled image promising "Free Delivery", which nothing in the
 * order flow honours.
 */
function BannerImage({ width, capLabel }: { width: number; capLabel: string }) {
  const height = (width * 1000) / 1600;
  return (
    <LinearGradient
      colors={[AppColors.primary, AppColors.primaryButton]}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={{ width, height, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ color: Colors.white, fontSize: 30, fontWeight: '900', textAlign: 'center' }}>{`Meals under ${capLabel}`}</Text>
    </LinearGradient>
  );
}

/** AnimatedContainer(250ms, easeOutCubic) for the morphing add buttons. */
function MorphBox({
  width,
  paddingHorizontal,
  borderColor,
  borderWidth,
  style,
  children,
}: {
  width?: number;
  paddingHorizontal?: number;
  borderColor: string;
  borderWidth: number;
  style: ViewStyle;
  children: React.ReactNode;
}) {
  const animated = useAnimatedStyle(() => {
    const cfg = { duration: 250, easing: Easing.out(Easing.cubic) };
    const s: Record<string, any> = {
      borderColor: withTiming(borderColor, cfg),
      borderWidth: withTiming(borderWidth, cfg),
    };
    if (width !== undefined) s.width = withTiming(width, cfg);
    if (paddingHorizontal !== undefined) s.paddingHorizontal = withTiming(paddingHorizontal, cfg);
    return s;
  });
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

