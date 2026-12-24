import { rupees } from '../../../core/utils/money';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated as RNAnimated,
  AppState,
  FlatList,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type TextStyle,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Svg, { Path } from 'react-native-svg';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SkeletonFoodItemCard, SkeletonMenu } from '../../common_widgets/skeleton_loading';
import { FutureProvider, useProviderRef, useWatch, type ProviderContainer } from '../../../core/state/riverpod';
import { ApiPaths } from '../../../core/config/api_config';
import { apiClientProvider } from '../../../di/network_providers';
import { Haptics } from '../../../core/utils/haptics';
import type { CategoryModel } from '../../../data/models/category_model';
import type { FoodModel } from '../../../data/models/food_model';
import { RestaurantModel } from '../../../data/models/restaurant_model';
import { catalogRemoteDataSourceProvider, restaurantByIdProvider, restaurantDetailProvider } from '../../../di/catalog_providers';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { usePopScope } from '../../../ui/pop_scope';
import { router } from '../../../ui/router';
import { showModalBottomSheet } from '../../../ui/overlay';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { vegFilterProvider } from '../../home/viewmodels/veg_filter_provider';
import { addAnotherOfFood, addFoodToCart, removeOneOfFood } from '../../cart/utils/cart_restaurant_guard';
import { cartViewModelProvider } from '../../cart/viewmodels/cart_viewmodel';
import { FloatingViewCartBar } from '../../cart/widgets/floating_view_cart_bar';
import { useAppRefreshControl } from '../../common_widgets/app_refresh_indicator';
import { SearchBarWidget, useTextEditingController } from '../../common_widgets/search_bar_widget';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { favoritesViewModelProvider } from '../../favorites/viewmodels/favorites_viewmodel';
import { homeViewModelProvider } from '../../home/viewmodels/home_viewmodel';
import { RouteNames } from '../../navigation/route_names';
import { VoiceSearchDialog } from '../../search/widgets/voice_search_dialog';
import { restaurantMenuProvider } from '../viewmodels/restaurant_detail_viewmodel';
import { FoodDetailSheet } from '../widgets/food_detail_sheet';
import { OfferUnlockStrip } from '../widgets/offer_unlock_strip';
import { offerHeadline, restaurantOffersProvider } from '../../offers/viewmodels/offers_viewmodel';
import { ReviewsSheet } from '../widgets/reviews_sheet';
import { RestaurantInfoScreen } from './restaurant_info_screen';
import { Deliverability } from '../../../core/state/deliverability';
import { OpenStatus } from '../../../core/state/open_status';
import { deliveryPointProvider } from '../../home/viewmodels/user_location_provider';

/**
 * Height of the pinned search + category-chips header. Scroll targets have
 * to clear it, otherwise a section lands underneath and looks unscrolled.
 */
// 8 + search (56) + 12 + diet chips (~40) + 8 + category tiles (112), plus a little slack.
const _stickyHeaderHeight = 244;

/**
 * How far the floating stack sits above the bottom edge: clear of the cart
 * bar when it is up, a plain margin when it is not. Derived from the bar's
 * own published height so the two cannot drift apart.
 */
const _floatingMargin = 20;
const _floatingGap = 10;

const _floatingStackOffset = ({ hasCart }: { hasCart: boolean }) =>
  hasCart ? _floatingMargin + FloatingViewCartBar.barHeight + _floatingGap : _floatingMargin;

/** Height of the cover photo below the status bar. */
const _coverHeight = 175;

const _categoryIcons: Record<string, string> = {
  recommended: '⭐️',
  bestsellers: '🔥',
  combos: '🎁',
  biryani: '🥣',
  kebabs: '🍢',
  rolls: '🌯',
  curries: '🍲',
  rice: '🍚',
  breads: '🍞',
  beverages: '🥤',
  desserts: '🍰',
  pizza: '🍕',
  burgers: '🍔',
  chicken: '🍗',
  'main course': '🍲',
};

const _iconForCategory = (name: string) => _categoryIcons[name.trim().toLowerCase()] ?? '🍽️';

/** Menu items bucketed by category, preserving the order the kitchen listed them in. */
function _groupByCategory(items: FoodModel[]): [string, FoodModel[]][] {
  const grouped = new Map<string, FoodModel[]>();
  for (const f of items) {
    const c = f.categoryName.trim();
    const key = c.length === 0 ? 'Other' : c;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(f);
  }
  return [...grouped.entries()];
}

function _menuCategories(menu: FoodModel[]): string[] {
  if (menu.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = ['All'];
  for (const f of menu) {
    const c = f.categoryName.trim();
    if (c.length === 0 || seen.has(c)) continue;
    seen.add(c);
    out.push(c);
  }
  return out;
}

/** RN: Riverpod's `ref.exists(p)` — whether the container already holds [p]. */
function _exists(container: ProviderContainer, p: unknown): boolean {
  let c: any = container;
  while (c) {
    if (c.elements instanceof Map && c.elements.has(p)) return true;
    c = c.parent;
  }
  return false;
}

/** Stand-in watched when there is no restaurant id (nothing is fetched). */
const _noMenuProvider = FutureProvider<FoodModel[]>(() => []);
const _noOffersProvider = FutureProvider<Record<string, any>[]>(() => []);

/** Curves.easeInOutCubic */
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

export interface RestaurantScreenProps {
  restaurant?: any;
}

export function RestaurantScreen({ restaurant }: RestaurantScreenProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const isDark = theme.isDark;

  const [selectedCategoryIndex, setSelectedCategoryIndex] = useState(0);
  // Home's Veg mode opens the menu already on Veg.
  const [isVegOnly, setIsVegOnly] = useState(() => ref.read(vegFilterProvider));
  const [isEggOnly, setIsEggOnly] = useState(false);
  const [isNonVegOnly, setIsNonVegOnly] = useState(false);
  const searchController = useTextEditingController();
  const [searchQuery, setSearchQuery] = useState('');
  const mounted = useRef(true);
  const selectedIndexRef = useRef(0);
  selectedIndexRef.current = selectedCategoryIndex;

  /**
   * The floating Menu button + offer strip, measured rather than assumed.
   *
   * Its height moves with the offer strip (loaded async, and it wraps on a
   * narrow screen or at a large text scale), so a hardcoded clearance left the
   * button sitting on top of the last dish card and its ADD button.
   */
  const [floatingStackHeight, setFloatingStackHeight] = useState(0);

  // Multiple carts: this restaurant's own cart (if any) is the one the cart
  // bar shows here, and its name is kept for the floating cart cards.
  useEffect(() => {
    const cart = ref.read(cartViewModelProvider.notifier);
    const id: string = (restaurant as any)?.id ?? '';
    if (id.length === 0) return;
    cart.noteRestaurant(id, `${(restaurant as any)?.name ?? ''}`);
    if (ref.read(cartViewModelProvider).parked.some((c) => c.restaurantId === id)) cart.activate(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(restaurant as any)?.id]);
  const _measureFloatingStack = (e: LayoutChangeEvent) => {
    const height = e.nativeEvent.layout.height;
    if (Math.abs(height - floatingStackHeight) < 0.5) return;
    setFloatingStackHeight(height);
  };

  /** One layout offset per rendered category section, so the menu index can scroll to it. */
  const sectionOffsets = useRef(new Map<string, number>());
  const mainBodyY = useRef(0);
  const headerBlockHeight = useRef(0);
  /** The pinned search/filter block as laid out: its size follows the screen and text scale. */
  const stickyHeight = useRef(0);
  const viewportHeight = useRef(0);
  const contentHeight = useRef(0);

  const _restaurant: RestaurantModel | null = restaurant instanceof RestaurantModel ? restaurant : null;
  // Too far to deliver to the current address (the server's reason), else null.
  const tooFarReason: string | null =
    Deliverability.reasonFor((restaurant as any)?.id, useWatch(deliveryPointProvider));
  const _restaurantId: string | null = (() => {
    const r = restaurant;
    if (r == null) return null;
    try {
      const id = (r as any).id;
      return typeof id === 'string' ? id : null;
    } catch {
      return null;
    }
  })();

  // Not taking orders (switched off, or outside its hours), else null. Asked
  // again while the page is open: a restaurant can go off or come back any time.
  const [closedReason, setClosedReason] = useState<string | null>(() => OpenStatus.closedReason(_restaurantId));
  useEffect(() => {
    const rid = _restaurantId;
    if (rid == null || rid.length === 0) return;
    let live = true;
    const check = async () => {
      try {
        await ref.read(catalogRemoteDataSourceProvider).getRestaurantById(rid);
      } catch {
        // Offline: keep the last answer; checkout has the final say.
      }
      if (live) setClosedReason(OpenStatus.closedReason(rid));
    };
    void check();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void check();
    }, 60 * 1000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void check();
    });
    return () => {
      live = false;
      clearInterval(timer);
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [_restaurantId]);

  /**
   * The menu after the veg / non-veg / search filters, but before the
   * category chip. The chip narrows the page to a single section; the menu
   * index deliberately still lists every category so you can jump out of the
   * one you're in.
   */
  const _filteredMenu = (menu: FoodModel[]): FoodModel[] => {
    let items = menu;
    if (isVegOnly) items = items.filter((f) => f.isVeg);
    if (isNonVegOnly) items = items.filter((f) => !f.isVeg && !f.isEgg);
    if (isEggOnly) items = items.filter((f) => f.isEgg);
    if (searchQuery.length > 0) {
      items = items.filter((f) => f.name.toLowerCase().includes(searchQuery));
    }
    return items;
  };

  // initState / dispose
  useEffect(() => {
    mounted.current = true;
    // The menu provider lives for the whole app session, so a dish or price
    // the admin changed stayed stale until the app was restarted. Reload it
    // each time the page opens; the old menu stays on screen meanwhile. Only
    // a menu cached from an earlier visit: a first visit is fetched fresh by
    // the build, and invalidating it would throw that fetch away.
    const menuId = _restaurantId;
    if (menuId != null && menuId.length > 0 && _exists(ref.container, restaurantMenuProvider(menuId))) {
      requestAnimationFrame(() => {
        if (mounted.current) ref.invalidate(restaurantMenuProvider(menuId));
      });
    }
    const listener = () => setSearchQuery(searchController.text.trim().toLowerCase());
    searchController.addListener(listener);
    return () => {
      mounted.current = false;
      searchController.removeListener(listener);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Scroll state -----------------------------------------------------------

  const scrollRef = useRef<ScrollView>(null);
  const scrollY = useRef(new RNAnimated.Value(0)).current;
  const currentOffset = useRef(0);

  /**
   * True while the photo is still behind the status bar — its icons go white
   * there, and back to dark once the photo has scrolled away. Flips only on
   * crossing that point, so scrolling does not rebuild the page.
   */
  const [overCover, setOverCover] = useState(true);
  /**
   * How many dishes are built so far. A long menu drawn all at once made the
   * page slow to open and, taking it down again, slow to leave.
   */
  const [shownDishes, setShownDishes] = useState(12);
  const dishTotal = useRef(0);
  /**
   * Dish rows already built, reused while the dish, its quantity and the look
   * are the same. Crossing the header or adding dishes redraws this page, and
   * redrawing every row with it made the scroll stick.
   */
  const dishRows = useRef(new Map<string, { food: FoodModel; qty: number; look: string; row: React.ReactElement }>());
  /** SliverPersistentHeader's overlapsContent: the pinned header has content under it. */
  const [headerOverlaps, setHeaderOverlaps] = useState(false);

  const _onPageScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = e.nativeEvent.contentOffset.y;
    currentOffset.current = offset;
    const over = offset < _coverHeight;
    if (over !== overCover) setOverCover(over);
    const overlaps = headerBlockHeight.current > 0 && offset > headerBlockHeight.current;
    if (overlaps !== headerOverlaps) setHeaderOverlaps(overlaps);
    if (contentHeight.current - offset < viewportHeight.current * 3) {
      setShownDishes((n) => (n < dishTotal.current ? n + 6 : n));
    }
  };

  const animateScrollTo = (target: number, duration: number) =>
    new Promise<void>((resolve) => {
      const start = currentOffset.current;
      const delta = target - start;
      if (Math.abs(delta) < 1) {
        resolve();
        return;
      }
      const t0 = Date.now();
      const step = () => {
        const t = Math.min(1, (Date.now() - t0) / duration);
        scrollRef.current?.scrollTo({ y: start + delta * easeInOutCubic(t), animated: false });
        if (t < 1 && mounted.current) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });

  /**
   * Scrolls the menu to [category]'s section.
   *
   * Sections for other categories only exist while the chip filter is on
   * "All", so the filter is cleared first and the frame allowed to lay out.
   */
  const _scrollToCategory = async (category: string) => {
    if (selectedIndexRef.current !== 0) {
      setSelectedCategoryIndex(0);
      await nextFrame();
      await nextFrame();
    }
    // The section may not be built yet: build the whole menu and wait for it.
    setShownDishes(Infinity);
    for (let i = 0; i < 60 && mounted.current && !sectionOffsets.current.has(category); i++) await nextFrame();
    if (!mounted.current) return;

    const sectionY = sectionOffsets.current.get(category);
    if (sectionY == null) return;

    // Park the heading just below the pinned header instead of under it.
    const alignment = Math.min(1, Math.max(0, (stickyHeight.current || _stickyHeaderHeight) / screenHeight));
    const vp = viewportHeight.current;
    const absoluteY = mainBodyY.current + 8 + sectionY;
    const maxScroll = Math.max(0, contentHeight.current - vp);
    const target = Math.min(maxScroll, Math.max(0, absoluteY - alignment * vp));
    await animateScrollTo(target, 450);
  };

  /**
   * The Zomato-style menu index: every category with its dish count, tapping
   * one jumps the page to that section.
   */
  const _showMenuCategorySheet = (menu: FoodModel[]) => {
    Haptics.medium();
    const grouped = _groupByCategory(menu);
    if (grouped.length === 0) return;

    void showModalBottomSheet<void>({
      backgroundColor: 'transparent',
      isScrollControlled: true,
      borderRadius: 0,
      builder: (close) => (
        <MenuIndexSheet
          grouped={grouped}
          onPick={(key) => {
            close();
            void _scrollToCategory(key);
          }}
        />
      ),
    });
  };

  // ---- PopScope ---------------------------------------------------------------

  usePopScope({
    canPop: false,
    onPopInvoked: (didPop) => {
      if (didPop) return;
      if (router.canPop()) {
        router.pop();
      } else {
        router.go(RouteNames.home);
      }
    },
  });

  // ---- Data -------------------------------------------------------------------

  const cart = useWatch(cartViewModelProvider);
  const id = _restaurantId;
  const hasId = id != null && id.length > 0;
  // RN: hooks can't be conditional, so without an id an always-empty menu is watched.
  const menuAsync = useWatch(hasId ? restaurantMenuProvider(id!) : _noMenuProvider);
  const loadedMenu: FoodModel[] = hasId ? (menuAsync.value ?? []) : [];
  // Coupons limited to some dishes (by dish or by menu section) are named on
  // those dishes' cards, e.g. "50% OFF · use BIRYANI50".
  const offersAsync = useWatch(hasId ? restaurantOffersProvider(id!) : _noOffersProvider);
  const dishCoupon = (f: FoodModel): string => {
    // Same key the server uses: trimmed, single spaces, lower case.
    const key = (c: unknown) => String(c ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
    const section = key(f.categoryName);
    for (const o of offersAsync.value ?? []) {
      const ids: string[] = (o['itemIds'] ?? []).map(String);
      const sections: string[] = (o['categoryNames'] ?? []).map(key);
      if (ids.includes(f.id) || (section.length > 0 && sections.includes(section))) {
        return `${offerHeadline(o)} · use ${o['couponCode']}`;
      }
    }
    return '';
  };
  const vegKitchen = _restaurant?.isPureVeg === true || (loadedMenu.length > 0 && loadedMenu.every((f) => f.isVeg));
  const favState = useWatch(favoritesViewModelProvider).value;
  const homeCategories = useWatch(homeViewModelProvider.select((s) => s.categories));

  const refreshControl = useAppRefreshControl(async () => {
    const rid = _restaurantId;
    if (rid == null || rid.length === 0) return;
    ref.invalidate(restaurantMenuProvider(rid));
    ref.invalidate(restaurantDetailProvider(rid));
    ref.invalidate(restaurantByIdProvider(rid));
    void ref
      .read(catalogRemoteDataSourceProvider)
      .getRestaurantById(rid)
      .catch(() => null)
      .then(() => {
        if (mounted.current) setClosedReason(OpenStatus.closedReason(rid));
      });
    try {
      await ref.read(restaurantMenuProvider(rid).future);
    } catch {
      // The menu section shows its own error and retry.
    }
  });

  const topInset = insets.top;
  const cover =
    _restaurant != null && _restaurant.coverImages.length > 0 ? _restaurant.coverImages[0] : (_restaurant?.imageUrl ?? '');
  const background = isDark ? AppColors.backgroundDark : palette.bg('#FAFDFF');

  const _openReviews = () => {
    const rid = _restaurantId;
    if (rid == null || rid.length === 0) return;
    Haptics.light();
    void ReviewsSheet.show({ restaurantId: rid, name: _restaurant?.name ?? '' });
  };

  const goBack = () => {
    if (router.canPop()) {
      router.pop();
    } else {
      router.go(RouteNames.home);
    }
  };

  // ---------------------------------------------------------------------------
  // 1. Hero cover + action buttons + overlaid info card
  // ---------------------------------------------------------------------------


  const headerAndInfoOverlay = (() => {
    const r = _restaurant;
    // Any customer rating shows (QA 159); only an unrated store is tagged new.
    const isNew = !(r?.hasRating ?? false);
    const ratingStr = isNew ? 'Newly Launched' : `${r!.rating.toFixed(1)} ★`;
    const reviewsStr = isNew || r!.reviewCount <= 0 ? '' : `${r!.reviewCount} rating${r!.reviewCount === 1 ? '' : 's'}`;
    const rId = _restaurantId ?? '';
    const isFav = favState?.restaurantIds.has(rId) ?? false;
    const meta = [
      ...((r?.priceForOne ?? 0) > 0 ? [`₹${r!.priceForOne.toFixed(0)} for one`] : []),
      ...((r?.deliveryTime ?? '').length > 0 ? [r!.deliveryTime] : []),
    ].join(' • ');
    const circle = {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: withAlpha(palette.bg(Colors.black), 0.45),
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    };

    return (
      <View>
        {/* Room for the cover photo, which is drawn behind the page so it can
            reach up under the status bar. */}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: _coverHeight }} />

        {/* Floating Action Circle Buttons */}
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            paddingHorizontal: 16,
            paddingVertical: 8,
            flexDirection: 'row',
            justifyContent: 'space-between',
            zIndex: 1,
          }}
        >
          <Pressable
            onPress={() => {
              Haptics.light();
              goBack();
            }}
          >
            <View style={circle}>
              <Icon name="arrow_back_rounded" color={Colors.white} size={20} />
            </View>
          </Pressable>
          <Pressable
            onPress={() => {
              Haptics.light();
              if (rId.length > 0) {
                void ref.read(favoritesViewModelProvider.notifier).toggle(rId, _restaurant);
              }
            }}
          >
            <View style={circle}>
              <Icon
                name={isFav ? 'favorite_rounded' : 'favorite_border_rounded'}
                color={isFav ? palette.fg('#EF4444') : Colors.white}
                size={20}
              />
            </View>
          </Pressable>
        </View>

        {/* Overlaid Floating White Restaurant Info Card */}
        <View style={{ paddingTop: 115, paddingLeft: 16, paddingRight: 16 }}>
          <View
            style={{
              padding: 10,
              backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
              borderRadius: 22,
              borderWidth: 1,
              borderColor: palette.line('#E2E8F0'),
              shadowColor: '#000',
              shadowOpacity: 0.08,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 4 },
              elevation: 6,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              {/* Brand Logo Badge Circle */}
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 21,
                  backgroundColor: palette.bg(Colors.black),
                  borderWidth: 2,
                  borderColor: palette.line(Colors.white),
                  shadowColor: '#000',
                  shadowOpacity: 0.12,
                  shadowRadius: 3,
                  shadowOffset: { width: 0, height: 2 },
                  elevation: 3,
                }}
              >
                <View style={{ flex: 1, borderRadius: 19, overflow: 'hidden' }}>
                  <SmartImage url={r?.imageUrl ?? ''} category={ImageCategory.brand} fit="cover" />
                </View>
              </View>
              <View style={{ width: 12 }} />
              <View style={{ flex: 1 }}>
                {/* Rating Pill — opens every rating and review. */}
                <Pressable onPress={_openReviews} style={{ alignSelf: 'flex-start' }}>
                  <View
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      backgroundColor: palette.bg('#F7E7E0'),
                      borderRadius: 6,
                      flexDirection: 'row',
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: '900', color: palette.fg(AppColors.primary) }}>
                      {ratingStr}
                    </Text>
                    {reviewsStr.length > 0 && <View style={{ width: 4 }} />}
                    <Text
                      numberOfLines={1}
                      style={{ flexShrink: 1, fontSize: 10, color: palette.fg('#64748B'), fontWeight: '500' }}
                    >
                      {reviewsStr}
                    </Text>
                  </View>
                </Pressable>
                <View style={{ height: 3 }} />

                {/* Restaurant Name. The name and its "i" open the restaurant's
                    details: hours, address, licences. */}
                <Pressable
                  disabled={_restaurantId == null}
                  onPress={() => {
                    if (_restaurantId != null) void RestaurantInfoScreen.open(_restaurantId, r?.name ?? '');
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {/* Wraps, never cut: a long name used to end in "…". */}
                    <Text
                      style={{
                        flexShrink: 1,
                        fontSize: 17,
                        fontWeight: '900',
                        color: isDark ? Colors.white : palette.fg('#0F172A'),
                        letterSpacing: -0.3,
                      }}
                    >
                      {r?.name ?? ''}
                    </Text>
                    <View style={{ width: 6 }} />
                    <Icon
                      name="info_outline_rounded"
                      size={18}
                      color={isDark ? Colors.white70 : palette.fg('#475569')}
                    />
                  </View>
                </Pressable>
                <View style={{ height: 2 }} />

                {/* Cuisines Text */}
                <Text style={{ fontSize: 11.5, color: palette.fg('#64748B'), fontWeight: '500' }}>
                  {r != null && r.tags.length > 0 ? r.tags.join(', ') : ''}
                </Text>
                <View style={{ height: 2 }} />

                {/* Meta details (Price • Time • Distance) */}
                <Text style={{ fontSize: 11.5, color: palette.fg('#64748B'), fontWeight: '600' }}>{meta}</Text>
                {/* Scooter Free Delivery Label */}
                {r?.isFreeDelivery === true && (
                  <>
                    <View style={{ height: 3 }} />
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Icon name="two_wheeler_rounded" size={14} color={palette.fg(AppColors.primary)} />
                      <View style={{ width: 4 }} />
                      <Text
                        numberOfLines={1}
                        style={{
                          flexShrink: 1,
                          fontSize: 10,
                          fontWeight: '900',
                          color: palette.fg(AppColors.primary),
                          letterSpacing: 0.2,
                        }}
                      >
                        FREE DELIVERY
                      </Text>
                    </View>
                  </>
                )}
              </View>

              {/* No offer badge here: it showed as an empty pill for most restaurants. */}
            </View>

          </View>
        </View>
      </View>
    );
  })();

  // ---------------------------------------------------------------------------
  // 3. Category chips (real menu categories)
  // ---------------------------------------------------------------------------

  /**
   * Category image for a menu section — read straight off this restaurant's
   * own menu items, falling back to the global cuisine categories for the
   * rare section whose own image is empty.
   */
  const _categoryImageFor = (catName: string, menu: FoodModel[]): string => {
    const target = catName.trim().toLowerCase();
    for (const f of menu) {
      if (f.categoryName.trim().toLowerCase() === target && f.categoryImage.length > 0) {
        return f.categoryImage;
      }
    }
    const backendCategories: CategoryModel[] = homeCategories.kind === 'data' ? (homeCategories.value ?? []) : [];
    for (const c of backendCategories) {
      if (c.name.trim().toLowerCase() === target) return c.imageUrl;
    }
    return '';
  };

  const categoryFilterChips = (() => {
    if (!hasId) return null;
    const menu = loadedMenu;
    const cats = _menuCategories(menu);
    if (cats.length === 0) return null;

    return (
      <View style={{ height: 112 }}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={cats}
          keyExtractor={(c, i) => `${i}_${c}`}
          contentContainerStyle={{ paddingHorizontal: 16 }}
          renderItem={({ item: catName, index }) => {
            const isAll = catName === 'All';
            const isActive = selectedCategoryIndex === index;
            const imageUrl = isAll ? '' : _categoryImageFor(catName, menu);
            return (
              <Pressable
                onPress={() => {
                  Haptics.light();
                  setSelectedCategoryIndex(index);
                }}
                style={{ width: 70, marginRight: 12, alignItems: 'center' }}
              >
                {isAll ? (
                  <View
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: 32,
                      backgroundColor: AppColors.primary,
                      alignItems: 'center',
                      justifyContent: 'center',
                      shadowColor: AppColors.primary,
                      shadowOpacity: 0.25,
                      shadowRadius: 4,
                      shadowOffset: { width: 0, height: 3 },
                      elevation: 4,
                    }}
                  >
                    <Icon name="grid_view_rounded" color={Colors.white} size={26} />
                  </View>
                ) : (
                  <View
                    style={{
                      width: 64,
                      height: 64,
                      padding: 2,
                      borderRadius: 32,
                      backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
                      borderWidth: isActive ? 2.0 : 1.2,
                      borderColor: isActive ? AppColors.primary : palette.line('#F1F5F9'),
                      shadowColor: '#000',
                      shadowOpacity: 0.05,
                      shadowRadius: 4,
                      shadowOffset: { width: 0, height: 3 },
                      elevation: 2,
                    }}
                  >
                    <View style={{ flex: 1, borderRadius: 32, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                      {imageUrl.length > 0 ? (
                        <SmartImage url={imageUrl} category={ImageCategory.category} fit="cover" />
                      ) : (
                        <Text style={{ fontSize: 26 }}>{_iconForCategory(catName)}</Text>
                      )}
                    </View>
                  </View>
                )}
                <View style={{ height: 3 }} />
                <View style={{ height: 30 }}>
                  <Text
                    numberOfLines={2}
                    style={{
                      textAlign: 'center',
                      fontSize: 12,
                      fontWeight: isActive ? '900' : '700',
                      color: isActive ? AppColors.primary : isDark ? Colors.white70 : '#334155',
                      lineHeight: 12 * 1.2,
                    }}
                  >
                    {catName}
                  </Text>
                </View>
                <View style={{ height: 3 }} />
                <ActiveUnderline active={isActive} />
              </Pressable>
            );
          }}
        />
      </View>
    );
  })();

  // ---------------------------------------------------------------------------
  // 4. Search bar & veg / non-veg toggles
  // ---------------------------------------------------------------------------

  /** One diet chip: the food-type mark, a label, tinted while selected. */
  const dietChip = (o: {
    label: string;
    color: string;
    tint: string;
    selected: boolean;
    mark: React.ReactNode;
    onPress: () => void;
  }) => (
    <Pressable
      style={{ flex: 1 }}
      onPress={() => {
        Haptics.light();
        o.onPress();
      }}
    >
      <View
        style={{
          justifyContent: 'center',
          paddingHorizontal: 10,
          paddingVertical: 10,
          backgroundColor: o.selected ? palette.bg(o.tint) : palette.bg(Colors.white),
          borderRadius: 20,
          borderWidth: 1.2,
          borderColor: o.selected ? palette.line(o.color) : palette.line('#E2E8F0'),
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <View
          style={{
            width: 13,
            height: 13,
            borderWidth: 1.2,
            borderColor: palette.line(o.color),
            borderRadius: 2,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {o.mark}
        </View>
        <View style={{ width: 7 }} />
        <Text style={{ fontSize: 13, fontWeight: '800', color: palette.fg('#0F172A') }}>{o.label}</Text>
        {o.selected && (
          <>
            <View style={{ width: 6 }} />
            <Icon name="close_rounded" size={14} color={palette.fg('#64748B')} />
          </>
        )}
      </View>
    </Pressable>
  );

  /** Only one diet filter at a time; tapping the active one clears it. */
  const setDiet = (diet: 'veg' | 'nonveg' | 'egg') => {
    const current = isVegOnly ? 'veg' : isNonVegOnly ? 'nonveg' : isEggOnly ? 'egg' : null;
    const next = current === diet ? null : diet;
    setIsVegOnly(next === 'veg');
    setIsNonVegOnly(next === 'nonveg');
    setIsEggOnly(next === 'egg');
  };

  const searchAndVegToggles = (
    <View style={{ paddingHorizontal: 16 }}>
      <SearchBarWidget
        controller={searchController}
        // Hints come from this restaurant's own menu categories.
        // Each becomes 'Search "<category>"'; a literal "Search in menu..." entry read 'Search "Search in menu..."'.
        categories={_menuCategories(loadedMenu).slice(1)}
        showScanner={false}
        showMic
        height={56}
        onChanged={(q) => setSearchQuery(q.trim().toLowerCase())}
        // What is said searches this menu, like typing it.
        onMicTap={async () => {
          const spoken = await VoiceSearchDialog.show();
          if (spoken == null || spoken.trim().length === 0 || !mounted.current) return;
          searchController.text = spoken.trim();
          setSearchQuery(spoken.trim().toLowerCase());
        }}
      />
      <View style={{ height: 12 }} />
      <View style={{ flexDirection: 'row', columnGap: 10 }}>
        {dietChip({
          label: 'Veg',
          color: '#16A34A',
          tint: '#E8F5E9',
          selected: isVegOnly,
          mark: <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: palette.bg('#16A34A') }} />,
          onPress: () => setDiet('veg'),
        })}
        {/* A pure-veg kitchen (flagged, or a menu of only veg dishes) has nothing non-veg or egg to filter for. */}
        {!vegKitchen && dietChip({
          label: 'Non-Veg',
          color: '#EF4444',
          tint: '#FFEBEE',
          selected: isNonVegOnly,
          mark: <Triangle size={6} color="#EF4444" />,
          onPress: () => setDiet('nonveg'),
        })}
        {!vegKitchen && dietChip({
          label: 'Egg',
          color: '#D97706',
          tint: '#FEF3C7',
          selected: isEggOnly,
          mark: <View style={{ width: 5, height: 6, borderRadius: 3, backgroundColor: palette.bg('#D97706') }} />,
          onPress: () => setDiet('egg'),
        })}
      </View>
    </View>
  );

  // ---------------------------------------------------------------------------
  // 5. Main body
  // ---------------------------------------------------------------------------

  /**
   * One menu dish, laid out like Zomato's: details on the left with the
   * full name (wrapping, never "…") and a description ending in "…more",
   * a large photo on the right with the ADD button over its bottom edge.
   */
  const dishCard = ({
    food,
    name,
    description,
    price,
    oldPrice,
    discount,
    coupon = '',
    isVeg,
    isEgg = false,
    isBestseller,
    imageUrl,
    quantity,
    onIncrement,
    onDecrement,
  }: {
    food: FoodModel | null;
    name: string;
    description: string;
    price: string;
    oldPrice: string;
    discount: string;
    coupon?: string;
    isVeg: boolean;
    isEgg?: boolean;
    isBestseller: boolean;
    imageUrl: string;
    quantity: number;
    onIncrement: () => void;
    onDecrement: () => void;
  }) => {
    const ink = palette.fg('#0F172A');
    const muted = palette.fg('#64748B');
    const vegColor = isVeg ? '#16A34A' : isEgg ? '#D97706' : '#EF4444';
    // Photo scales with the screen: about a third of its width.
    const photo = Math.min(150, Math.max(110, screenWidth * 0.34));

    return (
      <Pressable
        onPress={() => {
          Haptics.light();
          void FoodDetailSheet.show(food);
        }}
      >
        <View
          style={{
            paddingLeft: 14,
            paddingTop: 14,
            paddingRight: 12,
            paddingBottom: 14,
            backgroundColor: palette.bg(Colors.white),
            borderRadius: 16,
            borderWidth: 1,
            borderColor: palette.line('#E2E8F0'),
            shadowColor: '#000',
            shadowOpacity: 0.03,
            shadowRadius: 3,
            shadowOffset: { width: 0, height: 2 },
            elevation: 1,
            flexDirection: 'row',
            alignItems: 'flex-start',
          }}
        >
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={{
                  width: 14,
                  height: 14,
                  borderWidth: 1.4,
                  borderColor: vegColor,
                  borderRadius: 3,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {isVeg || isEgg ? (
                  <View style={{ width: 6, height: isEgg ? 7 : 6, borderRadius: 3, backgroundColor: vegColor }} />
                ) : (
                  <Triangle size={7} color={vegColor} />
                )}
              </View>
              {isBestseller && (
                <>
                  <View style={{ width: 6 }} />
                  <View
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      backgroundColor: palette.bg('#F7EBE6'),
                      borderRadius: 4,
                    }}
                  >
                    <Text style={{ fontSize: 9.5, fontWeight: '800', color: palette.fg(AppColors.primary) }}>Bestseller</Text>
                  </View>
                </>
              )}
            </View>
            <View style={{ height: 6 }} />
            {/* The whole name, on as many lines as it takes. */}
            <Text style={{ fontSize: 15.5, fontWeight: '800', lineHeight: 15.5 * 1.25, color: ink }}>{name}</Text>
            {/* The dish's own rating from customers who rated it. */}
            {(food?.totalRatings ?? 0) > 0 && (
              <>
                <View style={{ height: 4 }} />
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Icon name="star_rounded" size={15} color="#F59E0B" />
                  <View style={{ width: 3 }} />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: muted }}>
                    {`${food!.rating.toFixed(1)} (${food!.totalRatings})`}
                  </Text>
                </View>
              </>
            )}
            <View style={{ height: 6 }} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6 }}>
              <Text style={{ fontSize: 15, fontWeight: '900', color: ink }}>{price}</Text>
              {oldPrice.length > 0 && (
                <Text style={{ fontSize: 12.5, color: palette.fg('#94A3B8'), textDecorationLine: 'line-through' }}>
                  {oldPrice}
                </Text>
              )}
            </View>
            {discount.length > 0 && (
              <>
                <View style={{ height: 2 }} />
                <Text style={{ fontSize: 12, fontWeight: '800', color: palette.fg(AppColors.primary) }}>{discount}</Text>
              </>
            )}
            {coupon.length > 0 && (
              <>
                <View style={{ height: 6 }} />
                <View
                  style={{
                    alignSelf: 'flex-start',
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 6,
                    backgroundColor: palette.bg(AppColors.primaryTint),
                  }}
                >
                  <Icon name="local_offer_outlined" size={12} color={palette.fg(AppColors.primary)} />
                  <View style={{ width: 4 }} />
                  <Text style={{ fontSize: 11, fontWeight: '800', color: palette.fg(AppColors.primary) }}>{coupon}</Text>
                </View>
              </>
            )}
            {description.trim().length > 0 && (
              <>
                <View style={{ height: 8 }} />
                <ExpandableText
                  text={description}
                  style={{ fontSize: 12.5, color: muted, lineHeight: 12.5 * 1.35 }}
                  moreColor={ink}
                />
              </>
            )}
          </View>
          <View style={{ width: 12 }} />
          {/* Photo with the ADD button half over its bottom edge. */}
          <View style={{ width: photo, alignItems: 'center' }}>
            <View style={{ paddingBottom: 18 }}>
              <View style={{ width: photo, height: photo, borderRadius: 14, overflow: 'hidden' }}>
                <SmartImage url={imageUrl} category={ImageCategory.food} fit="cover" width={photo} height={photo} />
              </View>
            </View>
            <View style={{ position: 'absolute', bottom: 0 }}>
              <AddStepper quantity={quantity} onIncrement={onIncrement} onDecrement={onDecrement} />
            </View>
          </View>
        </View>
      </Pressable>
    );
  };

  /** Returns real food items list for a pre-filtered list of items. */
  const menuDishesForItems = (items: FoodModel[]) => {
    const out: React.ReactNode[] = [];
    const look = `${isDark}_${screenWidth}`;
    for (const f of items) {
      let qty = 0;
      for (const line of cart.items) {
        if (line.food.id === f.id) qty += line.quantity;
      }
      const coupon = dishCoupon(f);
      const built = dishRows.current.get(f.id);
      if (built != null && built.food === f && built.qty === qty && built.look === `${look}_${coupon}`) {
        out.push(built.row);
        continue;
      }
      const row = (
        <View key={`dish_${f.id}`}>
          {dishCard({
            food: f,
            name: f.name,
            description: f.description,
            // The price of a dish with sizes is its cheapest size, so say so.
            price: f.variants.length > 1 ? `${rupees(f.price)} onwards` : rupees(f.price),
            oldPrice: f.originalPrice != null ? rupees(f.originalPrice) : '',
            discount:
              f.originalPrice != null && f.originalPrice > f.price
                ? `${Math.round(((f.originalPrice - f.price) / f.originalPrice) * 100)}% OFF`
                : '',
            coupon,
            isVeg: f.isVeg,
            isEgg: f.isEgg,
            isBestseller: f.isPopular,
            imageUrl: f.imageUrl,
            quantity: qty,
            // The first add goes through addFoodToCart, which asks before
            // wiping a cart that belongs to another restaurant.
            // Once in the cart, a dish with sizes/add-ons asks "Repeat last"
            // or "I'll choose" so a different variant can be added.
            onIncrement: () => void (qty > 0 ? addAnotherOfFood(f, { ref }) : addFoodToCart(f, { ref })),
            onDecrement: () => removeOneOfFood(f, { ref }),
          })}
          <View style={{ height: 10 }} />
        </View>
      );
      dishRows.current.set(f.id, { food: f, qty, look: `${look}_${coupon}`, row });
      out.push(row);
    }
    return out;
  };

  /** Clean, elegant Empty State Card when restaurant has 0 dishes */
  const emptyMenuCard = (title: string) => (
    <View style={{ paddingHorizontal: 16, paddingVertical: 24 }}>
      <View
        style={{
          width: '100%',
          paddingHorizontal: 24,
          paddingVertical: 36,
          backgroundColor: palette.bg(Colors.white),
          borderRadius: 20,
          borderWidth: 1,
          borderColor: palette.line('#E2E8F0'),
          shadowColor: '#000',
          shadowOpacity: 0.03,
          shadowRadius: 5,
          shadowOffset: { width: 0, height: 4 },
          elevation: 1,
          alignItems: 'center',
        }}
      >
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: 32,
            backgroundColor: withAlpha(palette.bg(AppColors.primary), 0.1),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="restaurant_rounded" size={32} color={palette.fg(AppColors.primary)} />
        </View>
        <View style={{ height: 16 }} />
        <Text style={{ textAlign: 'center', fontSize: 16, fontWeight: '800', color: palette.fg('#0F172A') }}>{title}</Text>
        <View style={{ height: 6 }} />
        <Text style={{ textAlign: 'center', fontSize: 12.5, color: palette.fg('#64748B'), lineHeight: 12.5 * 1.4 }}>
          {'No menu items are listed for this restaurant right now.\nPlease explore other top restaurants nearby!'}
        </Text>
        <View style={{ height: 20 }} />
        <Pressable
          onPress={() => {
            Haptics.light();
            goBack();
          }}
          style={{
            backgroundColor: palette.bg(AppColors.primary),
            paddingHorizontal: 24,
            paddingVertical: 12,
            borderRadius: 12,
          }}
        >
          <Text style={{ fontWeight: '800', fontSize: 13, color: Colors.white }}>Explore Other Restaurants</Text>
        </Pressable>
      </View>
    </View>
  );

  /** Horizontal Bestsellers Carousel (at bottom of right area) */
  const horizontalBestsellersList = () => {
    const popular = loadedMenu.filter((f) => f.isPopular);
    if (popular.length === 0) return null;
    const dots = Math.min(4, Math.max(1, popular.length));
    return (
      <View>
        <View style={{ height: 195 }}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={popular}
            keyExtractor={(f) => f.id}
            renderItem={({ item: f }) => (
              <View
                style={{
                  width: 150,
                  marginRight: 10,
                  backgroundColor: palette.bg(Colors.white),
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: palette.line('#E2E8F0'),
                }}
              >
                <View style={{ height: 75, width: '100%', borderTopLeftRadius: 13, borderTopRightRadius: 13, overflow: 'hidden' }}>
                  <SmartImage url={f.imageUrl} category={ImageCategory.food} fit="cover" />
                </View>
                <View style={{ padding: 8 }}>
                  <Text numberOfLines={1} style={{ fontSize: 11.5, fontWeight: '800', color: palette.fg('#0F172A') }}>
                    {f.name}
                  </Text>
                  <View style={{ height: 2 }} />
                  <View
                    style={{
                      alignSelf: 'flex-start',
                      paddingHorizontal: 4,
                      paddingVertical: 1,
                      backgroundColor: palette.bg('#F7EBE6'),
                      borderRadius: 4,
                    }}
                  >
                    <Text style={{ fontSize: 8, fontWeight: '800', color: palette.fg(AppColors.primary) }}>Bestseller</Text>
                  </View>
                  <View style={{ height: 4 }} />
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ fontSize: 12, fontWeight: '900', color: palette.fg('#0F172A') }}>
                      {rupees(f.price)}
                    </Text>
                    {f.originalPrice != null && (
                      <>
                        <View style={{ width: 4 }} />
                        <Text style={{ fontSize: 10, color: palette.fg('#94A3B8'), textDecorationLine: 'line-through' }}>
                          {rupees(f.originalPrice)}
                        </Text>
                      </>
                    )}
                  </View>
                  <View style={{ height: 6 }} />
                  {/* Guarded like every other add: the bestsellers rail could
                      belong to a different restaurant. */}
                  <Pressable onPress={() => void addAnotherOfFood(f, { ref })}>
                    <View
                      style={{
                        height: 26,
                        width: '100%',
                        backgroundColor: palette.bg(Colors.white),
                        borderRadius: 8,
                        borderWidth: 1.2,
                        borderColor: palette.line(AppColors.primary),
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '900', color: palette.fg(AppColors.primary) }}>ADD</Text>
                      <View style={{ width: 2 }} />
                      <Icon name="add" size={12} color={palette.fg(AppColors.primary)} />
                    </View>
                  </Pressable>
                </View>
              </View>
            )}
          />
        </View>
        <View style={{ height: 6 }} />
        {/* Indicator Dots */}
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
          {Array.from({ length: dots }, (_, i) => (
            <View
              key={i}
              style={{
                marginHorizontal: 2,
                width: i === 0 ? 6 : 5,
                height: i === 0 ? 6 : 5,
                borderRadius: 3,
                backgroundColor: i === 0 ? palette.bg(AppColors.primary) : palette.bg('#CBD5E1'),
              }}
            />
          ))}
        </View>
      </View>
    );
  };

  const mainBody = (() => {
    if (!hasId) return emptyMenuCard('No menu available for this restaurant');
    const rid = id!;

    return menuAsync.when({
      loading: () => (
        <SkeletonMenu />
      ),
      error: (e) => (
        <View style={{ paddingHorizontal: 16, paddingVertical: 24 }}>
          <View
            style={{
              width: '100%',
              padding: 24,
              backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
              borderRadius: 20,
              borderWidth: 1,
              borderColor: palette.line('#E2E8F0'),
              alignItems: 'center',
            }}
          >
            <Icon name="wifi_off_rounded" size={44} color={palette.fg('#94A3B8')} />
            <View style={{ height: 12 }} />
            <Text style={{ fontSize: 15, fontWeight: '800', color: palette.fg('#0F172A') }}>{"Couldn't load the menu"}</Text>
            <View style={{ height: 4 }} />
            <Text style={{ fontSize: 12, color: palette.fg('#64748B') }}>{`${e}`}</Text>
            <View style={{ height: 14 }} />
            <Pressable
              onPress={() => ref.invalidate(restaurantMenuProvider(rid))}
              style={{
                backgroundColor: palette.bg(AppColors.primary),
                borderRadius: 12,
                paddingHorizontal: 24,
                height: 40,
                justifyContent: 'center',
                elevation: 1,
              }}
            >
              <Text style={{ color: Colors.white, fontWeight: '500', fontSize: 14 }}>Retry</Text>
            </Pressable>
          </View>
        </View>
      ),
      data: (menu) => {
        if (menu.length === 0) {
          return emptyMenuCard('This restaurant has no dishes yet');
        }

        const cats = _menuCategories(menu);
        const selected = selectedCategoryIndex < cats.length ? cats[selectedCategoryIndex] : cats[0];

        const items = _filteredMenu(menu).filter((f) => selected === 'All' || f.categoryName.trim() === selected);
        const bestsellers = menu.filter((f) => f.isPopular);
        dishTotal.current = items.length;
        const complete = shownDishes >= items.length;
        let room = shownDishes;

        return (
          <View style={{ paddingHorizontal: 16 }}>
            {items.length === 0 ? (
              <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                <Icon name="search_off_rounded" size={36} color={palette.fg('#94A3B8')} />
                <View style={{ height: 8 }} />
                <Text style={{ textAlign: 'center', fontSize: 12.5, color: palette.fg('#64748B'), fontWeight: '600' }}>
                  {searchQuery.length > 0 ? `No dishes match "${searchQuery}"` : 'No dishes match your active filter'}
                </Text>
              </View>
            ) : (
              // Rendered as one block per category, each recording the offset
              // the menu index scrolls to, instead of a single flat list.
              _groupByCategory(items).map(([key, value]) => {
                if (room <= 0) return null;
                const dishes = value.slice(0, room);
                room -= dishes.length;
                return (
                <View
                  key={`section_${key}`}
                  onLayout={(e) => {
                    sectionOffsets.current.set(key, e.nativeEvent.layout.y);
                  }}
                >
                  <View style={{ paddingBottom: 12, flexDirection: 'row', alignItems: 'center' }}>
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 16,
                        fontWeight: '900',
                        color: palette.fg('#94A3B8'),
                        letterSpacing: 0.2,
                      }}
                    >
                      {key}
                    </Text>
                    <Text style={{ fontSize: 12.5, fontWeight: '700', color: palette.fg('#94A3B8') }}>
                      {`${value.length}`}
                    </Text>
                  </View>
                  {menuDishesForItems(dishes)}
                  <View style={{ height: 14 }} />
                </View>
                );
              })
            )}
            {!complete && <SkeletonFoodItemCard />}

            {complete && bestsellers.length > 0 && (
              <>
                <View style={{ height: 20 }} />

                {/* Section 2 Header: Bestsellers Carousel Header */}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ fontSize: 12 }}>{'✨ '}</Text>
                    <Text style={{ fontSize: 14.5, fontWeight: '900', color: palette.fg('#0F172A') }}>Bestsellers</Text>
                    <Text style={{ fontSize: 12 }}>{' ✨'}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: palette.fg('#64748B') }}>See All</Text>
                    <View style={{ width: 2 }} />
                    <Icon name="chevron_right_rounded" color={palette.fg('#64748B')} size={16} />
                  </View>
                </View>

                <View style={{ height: 10 }} />

                {/* Horizontal Bestsellers Dishes Carousel */}
                {horizontalBestsellersList()}
              </>
            )}
            {complete && _restaurantId != null && (
              <MenuFooterNote restaurantId={_restaurantId} hasNutrition={loadedMenu.some((f) => f.calories > 0)} />
            )}
          </View>
        );
      },
    });
  })();

  // Sections are re-measured on each layout; drop stale ones when the filter changes.
  useEffect(() => {
    sectionOffsets.current.clear();
  }, [selectedCategoryIndex, isVegOnly, isNonVegOnly, isEggOnly, searchQuery]);

  // Only this restaurant's own cart; another restaurant's cart waits on Home.
  const hasCart = cart.items.length > 0 && cart.restaurantId === _restaurantId;

  return (
    <View style={{ flex: 1, backgroundColor: background }}>
      {/* White icons over the photo; the usual ones once it scrolls away. */}
      <StatusBar style={overCover || isDark ? 'light' : 'dark'} />

      {/* The cover photo, edge to edge: it reaches up under the status bar and
          moves with the page. Drawn behind the scroll view rather than inside
          it, because the scroll view stays inside the safe area so the pinned
          search bar docks below the status bar. */}
      <RNAnimated.View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: topInset + _coverHeight,
          transform: [
            {
              translateY: scrollY.interpolate({
                inputRange: [0, 1],
                outputRange: [0, -1],
                extrapolateLeft: 'clamp',
              }),
            },
          ],
        }}
      >
        <SmartImage url={cover} category={ImageCategory.restaurant} fit="cover" />
      </RNAnimated.View>

      <View style={{ flex: 1, paddingTop: topInset }}>
        {/* Pull down to reload the menu, prices and the restaurant's own
            details (open status, timings). */}
        <RNAnimated.ScrollView
          ref={scrollRef as any}
          alwaysBounceVertical
          scrollEventThrottle={16}
          refreshControl={refreshControl}
          stickyHeaderIndices={[1]}
          onLayout={(e) => {
            viewportHeight.current = e.nativeEvent.layout.height;
          }}
          onContentSizeChange={(_, hgt) => {
            contentHeight.current = hgt;
          }}
          onScroll={RNAnimated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
            useNativeDriver: true,
            listener: _onPageScroll,
          })}
        >
          {/* 1. Hero Cover Header Image & Overlaid Info Card (includes stats row) */}
          <View
            onLayout={(e) => {
              headerBlockHeight.current = e.nativeEvent.layout.height;
            }}
          >
            {headerAndInfoOverlay}
          </View>

          {/* 2 & 4. Search/Veg Toggles + Category Chips — pinned to the top on
              scroll, matching the Home screen's sticky behaviour. */}
          <View
            onLayout={(e) => {
              stickyHeight.current = e.nativeEvent.layout.height;
            }}
            style={{
              backgroundColor: background,
              ...(headerOverlaps
                ? {
                    shadowColor: '#000',
                    shadowOpacity: 0.05,
                    shadowRadius: 3,
                    shadowOffset: { width: 0, height: 2 },
                    elevation: 3,
                  }
                : {}),
            }}
          >
            <View style={{ height: 8 }} />
            {searchAndVegToggles}
            <View style={{ height: 8 }} />
            {categoryFilterChips}
          </View>

          {/* 5. Main body */}
          <View
            onLayout={(e) => {
              mainBodyY.current = e.nativeEvent.layout.y;
            }}
          >
            <View style={{ height: 8 }} />
            {(closedReason ?? tooFarReason) != null && (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  marginHorizontal: 16,
                  marginBottom: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 12,
                  borderWidth: 1,
                  backgroundColor: palette.bg('#FFF1F2'),
                  borderColor: palette.line('#FECDD3'),
                }}
              >
                <Icon
                  name={closedReason != null ? 'schedule_rounded' : 'location_on_rounded'}
                  size={18}
                  color={palette.fg('#E11D48')}
                />
                <View style={{ width: 8 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: palette.fg('#9F1239') }}>
                    {closedReason != null ? 'Not taking orders' : 'Outside your delivery area'}
                  </Text>
                  <View style={{ height: 2 }} />
                  <Text style={{ fontSize: 12, fontWeight: '500', color: palette.fg('#9F1239') }}>
                    {closedReason != null
                      ? `${closedReason} You can still browse the menu.`
                      : `${tooFarReason} You can browse the menu, but ordering needs a closer address.`}
                  </Text>
                </View>
              </View>
            )}
            {mainBody}
            {/* Clearance for everything floating over the bottom of this list,
                measured from the widgets themselves so the last dish card is
                always scrollable clear of the Menu button. */}
            <View
              style={{
                height: insets.bottom + _floatingStackOffset({ hasCart }) + floatingStackHeight + _floatingGap,
              }}
            />
          </View>
        </RNAnimated.ScrollView>
      </View>

      {/* Floating View Cart Bar shown when cart has items */}
      {hasCart && (
        <FloatingViewCartBar
          bottomOffset={_floatingMargin + insets.bottom}
          onTap={() => {
            Haptics.medium();
            void router.push(RouteNames.cart);
          }}
        />
      )}

      {/* Menu index + offer strip, stacked in one column so they sit above the
          cart bar without each needing its own hand-tuned offset. */}
      <View
        style={{
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: insets.bottom + _floatingStackOffset({ hasCart }),
          alignItems: 'flex-end',
        }}
        pointerEvents="box-none"
        onLayout={_measureFloatingStack}
      >
        {loadedMenu.length > 0 && (
          <>
            <Pressable onPress={() => _showMenuCategorySheet(_filteredMenu(loadedMenu))}>
              {/* A shade deeper than the brand teal so it holds its own over
                  photography, which the lighter tone did not. */}
              <View
                style={{
                  paddingHorizontal: 18,
                  paddingVertical: 10,
                  backgroundColor: AppColors.primaryDeep,
                  borderRadius: 24,
                  shadowColor: AppColors.primaryDeep,
                  shadowOpacity: 0.45,
                  shadowRadius: 7,
                  shadowOffset: { width: 0, height: 5 },
                  elevation: 8,
                  flexDirection: 'row',
                  alignItems: 'center',
                }}
              >
                <Icon name="menu_book_rounded" color={Colors.white} size={18} />
                <View style={{ width: 8 }} />
                <Text style={{ color: Colors.white, fontSize: 14, fontWeight: '900', letterSpacing: 0.3 }}>Menu</Text>
              </View>
            </Pressable>
            <View style={{ height: 10 }} />
          </>
        )}
        {hasId && (
          <View style={{ alignSelf: 'stretch' }}>
            <OfferUnlockStrip restaurantId={id!} />
          </View>
        )}
      </View>
    </View>
  );
}

// -----------------------------------------------------------------------------
// Private widgets
// -----------------------------------------------------------------------------

function MenuIndexSheet({ grouped, onPick }: { grouped: [string, FoodModel[]][]; onPick: (key: string) => void }) {
  const palette = usePalette();
  const { height } = useWindowDimensions();
  return (
    <View
      style={{
        maxHeight: height * 0.7,
        margin: 16,
        backgroundColor: palette.bg(Colors.white),
        borderRadius: 20,
        overflow: 'hidden',
      }}
    >
      <FlatList
        data={grouped}
        keyExtractor={([k]) => k}
        contentContainerStyle={{ paddingVertical: 8 }}
        ItemSeparatorComponent={() => (
          <View style={{ height: 1, marginHorizontal: 20, backgroundColor: palette.line('#F1F5F9') }} />
        )}
        renderItem={({ item: [key, value] }) => (
          <Pressable onPress={() => onPick(key)}>
            <View style={{ paddingHorizontal: 20, paddingVertical: 14, flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: palette.fg('#0F172A') }}>{key}</Text>
              <Text style={{ fontSize: 15, fontWeight: '700', color: palette.fg('#64748B') }}>{`${value.length}`}</Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}


function ActiveUnderline({ active }: { active: boolean }) {
  const style = useAnimatedStyle(() => ({ width: withTiming(active ? 16 : 0, { duration: 200 }) }));
  return <Animated.View style={[{ height: 3, backgroundColor: AppColors.primary, borderRadius: 2 }, style]} />;
}

/** _TrianglePainter: a filled triangle pointing up. */
function Triangle({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size}>
      <Path d={`M${size / 2} 0 L${size} ${size} L0 ${size} Z`} fill={color} />
    </Svg>
  );
}

/** The dish card's ADD button, turning into − n + once added. */
function AddStepper({
  quantity,
  onIncrement,
  onDecrement,
}: {
  quantity: number;
  onIncrement: () => void;
  onDecrement: () => void;
}) {
  const palette = usePalette();
  const accent = AppColors.primaryDeep;
  const zone = (key: string, child: React.ReactNode, onTap: (() => void) | null) => (
    <Pressable
      key={key}
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' }}
      onPress={
        onTap == null
          ? () => {}
          : () => {
              Haptics.light();
              onTap();
            }
      }
    >
      {child}
    </Pressable>
  );

  return (
    // Swallows taps on the border and padding too.
    <Pressable onPress={() => {}}>
      <View
        style={{
          width: 104,
          height: 38,
          // Solid, since it sits over the photo.
          backgroundColor: palette.bg(Colors.white),
          borderRadius: 10,
          borderWidth: 1.6,
          borderColor: accent,
          shadowColor: '#000',
          shadowOpacity: 0.12,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 3 },
          elevation: 4,
          flexDirection: 'row',
        }}
      >
        {quantity > 0
          ? [
              zone('minus', <Icon name="remove_rounded" size={18} color={accent} />, onDecrement),
              zone(
                'qty',
                <Text style={{ fontSize: 15, fontWeight: '900', color: accent }}>{`${quantity}`}</Text>,
                null,
              ),
              zone('plus', <Icon name="add_rounded" size={18} color={accent} />, onIncrement),
            ]
          : zone(
              'add',
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ fontSize: 15, fontWeight: '900', letterSpacing: 0.4, color: accent }}>ADD</Text>
                <View style={{ width: 4 }} />
                <Icon name="add_rounded" size={16} color={accent} />
              </View>,
              onIncrement,
            )}
      </View>
    </Pressable>
  );
}

/**
 * Two lines of description ending in "…more"; tapping it shows the rest.
 * Nothing is cut off with no way to read it.
 *
 * RN: there is no synchronous TextPainter, so the two-line prefix comes from
 * an invisible full-text layout (onTextLayout) and is trimmed to leave room
 * for "…more" instead of a binary search.
 */
function ExpandableText({ text, style, moreColor }: { text: string; style: TextStyle; moreColor: string }) {
  const _lines = 2;
  const [expanded, setExpanded] = useState(false);
  const [lines, setLines] = useState<string[] | null>(null);

  const moreStyle: TextStyle = { ...style, fontWeight: '800', color: moreColor };
  const measurer = (
    <Text
      style={[style, { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 }]}
      onTextLayout={(e) => setLines(e.nativeEvent.lines.map((l) => l.text))}
    >
      {text}
    </Text>
  );

  if (lines == null || lines.length <= _lines) {
    return (
      <View>
        {measurer}
        <Text style={style}>{text}</Text>
      </View>
    );
  }

  let shown = text;
  if (!expanded) {
    // Longest prefix that still fits in two lines with "…more" after it.
    const prefix = lines.slice(0, _lines).join('');
    shown = prefix.slice(0, Math.max(0, prefix.length - 7)).trimEnd();
  }

  return (
    <View>
      {measurer}
      {/* Toggles here instead of opening the dish sheet. */}
      <Pressable onPress={() => setExpanded((v) => !v)}>
        <Text style={style}>
          {shown}
          <Text style={moreStyle}>{expanded ? '  less' : '…more'}</Text>
        </Text>
      </Pressable>
    </View>
  );
}

/** The store's menu notes from the server: disclaimer, nutrition, taxes, packing, FSSAI. */
const menuFooterProvider = FutureProvider.family<Record<string, any> | null, string>(async (ref, id) => {
  const data = await ref.watch(apiClientProvider).get<Record<string, any>>(ApiPaths.restaurantById(id), { auth: false });
  const r = data?.['restaurant'] ?? data;
  return r?.['menuFooter'] ?? null;
});

function MenuFooterNote({ restaurantId, hasNutrition }: { restaurantId: string; hasNutrition: boolean }) {
  const palette = usePalette();
  const footer = useWatch(menuFooterProvider(restaurantId)).valueOrNull;
  if (footer == null) return null;
  // The server's nutrition note is one generic "2,000 kcal" line for every store (QA 160): shown only
  // when this menu's dishes carry their own calories.
  const notes: { key: string; title: string; text: string }[] = (Array.isArray(footer['notes']) ? footer['notes'] : []).filter(
    (n: { key: string }) => hasNutrition || n.key !== 'nutrition',
  );
  const muted = palette.fg('#64748B');
  return (
    <View
      style={{
        marginTop: 24,
        paddingTop: 16,
        borderTopWidth: 1,
        borderTopColor: palette.line('#E2E8F0'),
      }}
    >
      {notes.map((n) => (
        <View key={n.key} style={{ marginBottom: 12 }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: palette.fg('#475569') }}>{n.title}</Text>
          <Text style={{ fontSize: 11.5, lineHeight: 16, color: muted, marginTop: 2 }}>{n.text}</Text>
        </View>
      ))}
      {(footer['legalName'] || footer['address']) && (
        <View style={{ marginBottom: 12 }}>
          {footer['legalName'] ? (
            <Text style={{ fontSize: 12, fontWeight: '700', color: palette.fg('#475569') }}>{footer['legalName']}</Text>
          ) : null}
          {footer['address'] ? <Text style={{ fontSize: 11.5, lineHeight: 16, color: muted, marginTop: 2 }}>{footer['address']}</Text> : null}
        </View>
      )}
    </View>
  );
}
