import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  BackHandler,
  FlatList,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Image as ExpoImage } from 'expo-image';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { StatusBar } from 'expo-status-bar';
import { useIsFocused, useScrollToTop } from '@react-navigation/native';
import { SkeletonRestaurants, SkeletonTileRow } from '../common_widgets/skeleton_loading';
import { ApiConfig } from '../../core/config/api_config';
import { AppConstants } from '../../core/constants/app_constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Haptics } from "../../core/utils/haptics";
import type { AddressModel } from "../../data/models/address_model";
import type { CategoryModel } from "../../data/models/category_model";
import type { PromoBannerModel } from "../../data/models/promo_banner_model";
import type { RestaurantModel } from "../../data/models/restaurant_model";
import {
  AppColors,
  Colors,
  lerpColor,
  usePalette,
  withAlpha,
} from "../branding/app_colors";
import { useAppTheme } from "../branding/app_theme";
import { useAppRefreshControl } from "../common_widgets/app_refresh_indicator";
import { ImageCategory, SmartImage } from "../common_widgets/smart_image";
import type { FoodModel } from "../../data/models/food_model";
import { showExitConfirmationDialog } from "../common_widgets/exit_confirmation_dialog";
import { RouteNames } from "../navigation/route_names";
import { activeOrderViewModelProvider } from "../orders/viewmodels/active_order_viewmodel";
import { addressViewModelProvider } from "../address/viewmodels/address_viewmodel";
import { cartViewModelProvider } from "../cart/viewmodels/cart_viewmodel";
import { VoiceSearchDialog } from "../search/widgets/voice_search_dialog";
import { authViewModelProvider } from "../auth/viewmodels/auth_viewmodel";
import { businessSettingsProvider } from "../cms/viewmodels/business_settings_provider";
import { notificationInboxProvider } from "../notifications/viewmodels/notification_inbox_viewmodel";
import {
  dealBannersProvider,
  heroBannersProvider,
  offerBannersProvider,
  orderablePromoBannersProvider,
  promoBannersProvider,
  withoutClosedRestaurants,
} from "./viewmodels/banners_viewmodel";
import {
  asDataValue,
  homeViewModelProvider,
  nothingServedHereProvider,
  withTimeout,
} from "./viewmodels/home_viewmodel";
import { zoneViewModelProvider } from "./viewmodels/zone_viewmodel";
import { recommendedRestaurantIdsProvider } from "./viewmodels/recommended_viewmodel";
import {
  nonVegFilterProvider,
  vegFilterProvider,
} from "./viewmodels/veg_filter_provider";
import { OutOfZoneView } from "./widgets/out_of_zone_view";
import { HomeFilterArgs } from "./screens/home_filter_screen";
import { openCategory } from "./screens/all_categories_screen";
import { LocationAccessPrompt } from "./widgets/location_access_prompt";
import { AddressPickerSheet } from "../address/widgets/address_picker_sheet";
import { PromoBannerCarousel } from "./widgets/promo_banner_carousel";
import { ChristmasHeaderFx, SnowCap } from "./widgets/christmas_fx";
import { seasonalThemeProvider } from "../branding/seasonal_theme_provider";
import { notePageScroll, RestaurantCard } from "./widgets/restaurant_card";
import { RecommendedRail } from "./widgets/recommended_rail";
import { TopRestaurantCard } from "./widgets/top_restaurant_card";
import {
  UserLocation,
  exploringAddressProvider,
  exploringHereProvider,
  userLocationProvider,
} from "./viewmodels/user_location_provider";
import { restaurantMenuProvider } from "../restaurant/viewmodels/restaurant_detail_viewmodel";
import { tipConfigProvider } from "../checkout/viewmodels/checkout_viewmodel";
import { useListen, useProviderRef, useWatch } from "../../core/state/riverpod";
import { usePopScope } from "../../ui/pop_scope";
import {
  createScrollDirectionTracker,
  setBottomNavVisible,
} from "../../ui/bottom_nav_visibility";
import { Icon } from "../../ui/Icon";
import { Text } from "../../ui/Text";
import { buildLocation, router } from "../../ui/router";
import { h, r, sp, w } from "../../ui/screen_util";

/** Flutter BoxShadow(black @ alpha, blurRadius, offset(0, dy)). */
function shadow(alpha: number, blurRadius: number, dy: number, color = '#000000'): ViewStyle {
  return Platform.select<ViewStyle>({
    ios: { shadowColor: color, shadowOpacity: alpha, shadowRadius: blurRadius / 2, shadowOffset: { width: 0, height: dy } },
    default: { elevation: blurRadius / 2, shadowColor: color },
  });
}

export function HomeScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { width: screenWidth } = useWindowDimensions();
  const isDark = theme.isDark;

  const scrollRef = useRef<FlatList<RestaurantModel>>(null);
  // Where "N Restaurants near you" starts in the page; the "All" category scrolls here.
  const [allRestaurantsY, setAllRestaurantsY] = useState(0);
  // Bottom-nav re-tap scrolls back to the top.
  useScrollToTop(scrollRef);
  const [selectedCategoryIndex, setSelectedCategoryIndex] = useState(0);
  // Past the hero or not: only HomeStatusChrome re-renders for it, never the page.
  const setScrolledRef = useRef<(next: boolean) => void>(() => {});
  const [heroMeasured, setHeroMeasured] = useState(0);
  const [searchY, setSearchY] = useState(0);
  // Drives the sticky search on the native thread: no re-render while scrolling.
  const scrollY = useRef(new Animated.Value(0)).current;
  // Scrolling down hides the bottom nav, scrolling up brings it back.
  const trackNav = useRef(createScrollDirectionTracker()).current;
  useEffect(() => {
    if (!isFocused) setBottomNavVisible(true);
    return () => setBottomNavVisible(true);
  }, [isFocused]);

  // A category tap opens its own screen; back on Home the row is showing
  // everything again, so the selection returns to "All".
  useEffect(() => {
    if (isFocused) setSelectedCategoryIndex(0);
  }, [isFocused]);
  const mountedRef = useRef(true);

  const addresses = useWatch(addressViewModelProvider) as AddressModel[];
  const exploring = useWatch(exploringHereProvider);
  // Only the values: a reload that ends on the same answer draws nothing.
  const exploringAddress = useWatch(exploringAddressProvider.select((a) => a.value ?? null));
  const zoneName = useWatch(zoneViewModelProvider.select((z) => asDataValue(z)?.name ?? null));
  const homeState = useWatch(homeViewModelProvider);
  const nothingServedHere = useWatch(nothingServedHereProvider);
  const promoBanners = useWatch(orderablePromoBannersProvider);
  // The admin's seasonal theme: Christmas decorates the header and warms the page.
  const christmas = useWatch(seasonalThemeProvider) === 'christmas';
  const offerBannerList = useWatch(offerBannersProvider.select(asDataValue));
  const cartHasItems = useWatch(cartViewModelProvider.select((s) => s.items.length > 0));
  const recommendedIds = useWatch(recommendedRestaurantIdsProvider.select(asDataValue)) ?? [];
  const business = useWatch(businessSettingsProvider).value as Record<string, any> | undefined;
  const unreadCount = useWatch(notificationInboxProvider.select((s) => s.unreadCount));
  // Veg mode: the listing API has no veg parameter, so pure-veg is filtered here.
  const vegOnly = useWatch(vegFilterProvider);
  // Non-Veg chip: restaurants that serve non-veg. Veg mode wins if both are on.
  // The Non-Veg switch is gone (one Veg switch: on = pure veg, off = all).
  const nonVegOnly = false;
  const vegPass = (r: RestaurantModel) =>
    vegOnly ? r.isPureVeg : nonVegOnly ? !r.isPureVeg : true;
  /** Only one diet filter at a time; tapping the active one clears it (QA #31). */
  const setDiet = (diet: "veg" | "nonveg") => {
    Haptics.light();
    const next = (diet === "veg" ? vegOnly : nonVegOnly) ? null : diet;
    ref.read(vegFilterProvider.notifier).set(next === "veg");
    ref.read(nonVegFilterProvider.notifier).set(next === "nonveg");
  };
  const avatarUrl = ApiConfig.resolveMedia(
    useWatch(authViewModelProvider).value?.avatarUrl ?? "",
  );

  /** Fetches every banner row again. The app's GET cache always asks the server too. */
  const reloadBanners = useCallback(() => {
    ref.invalidate(heroBannersProvider);
    ref.invalidate(recommendedRestaurantIdsProvider);
    ref.invalidate(businessSettingsProvider);
    ref.invalidate(promoBannersProvider);
    ref.invalidate(dealBannersProvider);
    ref.invalidate(offerBannersProvider);
  }, [ref]);

  /**
   * Shown once per visit to Home, and only when location came back refused:
   * the saved addresses are the way to keep going, so they are put in front of
   * the customer rather than left behind a tap on the header.
   */
  const offeredSavedAddresses = useRef(false);

  const offerSavedAddresses = useCallback(async () => {
    if (!mountedRef.current || offeredSavedAddresses.current) return;

    // Let the first lookup settle before calling location refused — judging it
    // while the provider is still loading would skip the sheet every time.
    try {
      await withTimeout(ref.read(userLocationProvider.future), 4000).catch(() => null);
    } catch {
      // ignore
    }

    if (!mountedRef.current || offeredSavedAddresses.current) return;
    if (UserLocation.lastKnown != null) return;
    // Nothing to offer: the empty-state sheet would just be a dead end, and the
    // full-screen location gate already covers that case. Addresses load after
    // sign-in, so the listener below calls this again when they arrive.
    if ((ref.read(addressViewModelProvider) as AddressModel[]).length === 0) return;

    offeredSavedAddresses.current = true;
    await AddressPickerSheet.show();
  }, [ref]);

  useEffect(() => {
    mountedRef.current = true;
    // addPostFrameCallback
    const raf = requestAnimationFrame(() => {
      if (!mountedRef.current) return;
      void ref.read(activeOrderViewModelProvider.notifier).fetchActiveOrder();
      // Ask for location here rather than leaving the customer on "Select
      // location" with no way to know what is wrong.
      void LocationAccessPrompt.ensure().then(() => offerSavedAddresses());
    });

    /**
     * Re-checks location when the app comes back to the foreground.
     *
     * Without this, a customer who followed the prompt into system settings,
     * switched GPS on and returned came back to the same unfiltered listing.
     */
    let pausedAt: number | null = null;
    let lastState = AppState.currentState;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background' && lastState !== 'background') pausedAt = Date.now();
      if (next === 'active' && lastState !== 'active') {
        // Back after a while: banners may have started or ended meanwhile.
        const away = pausedAt == null ? 0 : Date.now() - pausedAt;
        if (mountedRef.current && away > 5 * 60 * 1000) reloadBanners();
        // Restaurants go online and offline all day. Silent refresh — the list
        // stays on screen while it updates.
        if (mountedRef.current && away > 5000) {
          void ref.read(homeViewModelProvider.notifier).loadHomeData({ isRefresh: true });
        }
        // Only when we still have no fix — otherwise every tab switch would
        // re-run zone detection and the whole home feed with it.
        if (mountedRef.current && UserLocation.lastKnown == null) {
          ref.invalidate(userLocationProvider);
          ref.invalidate(zoneViewModelProvider);
        }
      }
      lastState = next;
    });

    return () => {
      mountedRef.current = false;
      cancelAnimationFrame(raf);
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Saved addresses arrive over the network after sign-in, so the offer made
  // on mount can run before there is anything to offer. Retry when the list
  // lands; offerSavedAddresses only ever opens once.
  useListen(addressViewModelProvider, (_previous, next) => {
    if ((next as AddressModel[]).length > 0) void offerSavedAddresses();
  });

  // PopScope(canPop: false): back on Home asks before leaving the app.
  usePopScope({
    canPop: false,
    onPopInvoked: (didPop) => {
      if (didPop) return;
      void showExitConfirmationDialog().then((shouldExit) => {
        if (shouldExit === true) BackHandler.exitApp();
      });
    },
  });

  const refreshControl = useAppRefreshControl(async () => {
    // Banners are separate providers that nothing else reloads, so an admin's
    // banner change only appeared after an app restart.
    reloadBanners();
    // Menus and tip settings are cached for the app session too; drop them so
    // prices and tips the admin changed show now.
    ref.invalidate(restaurantMenuProvider);
    ref.invalidate(tipConfigProvider);
    await ref.read(homeViewModelProvider.notifier).loadHomeData({ isRefresh: true });
    await ref.read(activeOrderViewModelProvider.notifier).fetchActiveOrder({ isRefresh: true });
  });

  /**
   * Where we're delivering to: the user's default saved address if there is
   * one, otherwise the detected serviceable zone.
   */
  const deliveryAddress: AddressModel | null = (() => {
    for (const a of addresses) {
      if (a.isDefault) return a;
    }
    return addresses.length > 0 ? addresses[addresses.length - 1] : null;
  })();

  /** The delivery pill's line: the chosen address, else the detected zone. */
  const locationLine = (): string => {
    if (exploring) return exploringAddress ?? (UserLocation.lastKnown != null ? 'Current location' : 'Finding your location…');
    const a = deliveryAddress;
    if (a != null) {
      const parts = [a.city, a.state].filter((p) => p != null && p.length > 0);
      if (parts.length > 0) return parts.join(', ');
      if (a.title.length > 0) return a.title;
      if (a.fullAddress.length > 0) return a.fullAddress;
    }
    return zoneName ?? 'Select location';
  };

  /**
   * Search and Offers are tabs, so they switch branch rather than pushing a
   * second copy of the shell on top of the current one.
   */
  const goTab = (route: string) => {
    Haptics.light();
    router.go(route);
  };

  /** [restaurant] is the tapped model, so the detail screen opens on real data. */
  const openRestaurantDetail = (restaurant?: RestaurantModel) => {
    Haptics.light();
    void router.push(RouteNames.restaurantDetail, restaurant);
  };

  /**
   * True when the home feed failed outright and there is nothing cached to
   * show. Without this every section quietly collapses and the user is left
   * staring at a blank screen with no idea why.
   */
  const homeFailed = (() => {
    const restaurants = homeState.nearbyRestaurants;
    return restaurants.hasError && (asDataValue(restaurants) ?? []).length === 0;
  })();

  /**
   * A banner with no `ctaLink` is decorative and does nothing on tap.
   * External links open in the browser; in-app links are pushed only when
   * they match [PromoBannerModel.destination]'s route whitelist.
   */
  const openOfferBanner = (banner: PromoBannerModel) => {
    const dest = banner.destination;
    if (dest == null) return;
    if (dest.startsWith('http://') || dest.startsWith('https://')) {
      void Linking.openURL(dest);
      return;
    }
    void router.push(dest);
  };

  // No zone and no restaurant here: a plain screen with only the message and the
  // change-address button. Kept out of the feed's scroll view on purpose.
  if (nothingServedHere) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: isDark ? AppColors.backgroundDark : '#FAFDFF',
          paddingTop: insets.top,
        }}
      >
        <OutOfZoneView />
      </View>
    );
  }

  // ---------------------------------------------------------------------------
  // Sections
  // ---------------------------------------------------------------------------

  const ink = isDark ? Colors.white : '#1A1A1A';
  const muted = isDark ? palette.fg('#94A3B8') : '#6B7280';
  const pageBg = isDark ? AppColors.backgroundDark : christmas ? '#FFF8EE' : '#FFFFFF';

  /** Brand name from the admin's business settings, for the load-failure message. */
  const brandName: string = (business?.companyName as string | undefined)?.trim() || AppConstants.appName;

  /** City for "Most loved restaurants in …": the delivery address, else the detected zone. */
  const cityName: string | null = (() => {
    if (deliveryAddress != null && deliveryAddress.city.length > 0) return deliveryAddress.city;
    return zoneName;
  })();

  // Sizes are in the reference design's pixels (853 wide), scaled to this screen.
  const k = screenWidth / 853;
  const px = (n: number) => n * k;
  /** Breathing room between home sections (~30dp). */
  const sectionGap = px(64);

  /**
   * The header carousel: only the admin's "Promotional Banners". The
   * website's home (hero) banners stay off it — admins put there what they
   * mean for the app. With none, the header is the plain orange-wave one.
   */
  const headerBanners = promoBanners;

  /** Delivery address + bell + account, drawn over the header. */
  const onBanner = headerBanners.length > 0;
  const headerTopRow = (
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: px(28) }}>
        {/* Plain text, no card: white with a soft shadow over a banner, ink on the plain header. */}
        <Pressable
          hitSlop={8}
          onPress={() => {
            Haptics.light();
            void AddressPickerSheet.show();
          }}
          style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center' }}
        >
          <Icon name="location_on_rounded" color={onBanner ? Colors.white : AppColors.primary} size={px(46)} />
          <View style={{ width: px(8) }} />
          <View style={{ flexShrink: 1 }}>
            <Text style={[{ fontSize: px(22), lineHeight: px(27), fontWeight: '500', color: onBanner ? Colors.white : muted }, onBanner ? _textShadow : null]}>
              Deliver to
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text
                numberOfLines={1}
                style={[{ flexShrink: 1, fontSize: px(29), lineHeight: px(36), fontWeight: '700', color: onBanner ? Colors.white : ink }, onBanner ? _textShadow : null]}
              >
                {locationLine()}
              </Text>
              <Icon name="keyboard_arrow_down_rounded" color={onBanner ? Colors.white : ink} size={px(38)} />
            </View>
          </View>
        </Pressable>

        <View style={{ flex: 1, minWidth: px(20) }} />

        <Pressable
          hitSlop={10}
          onPress={() => {
            Haptics.light();
            void router.push(RouteNames.notifications);
          }}
          style={[
            { width: px(68), height: px(68), borderRadius: px(34), alignItems: 'center', justifyContent: 'center' },
            { backgroundColor: isDark ? AppColors.surfaceDark : Colors.white },
            shadow(0.15, 8, 2),
          ]}
        >
          <Icon name="notifications_none_rounded" color={ink} size={px(38)} />
          {unreadCount > 0 && (
            <View
              style={{
                position: 'absolute',
                top: px(12),
                right: px(13),
                width: px(14),
                height: px(14),
                borderRadius: px(7),
                backgroundColor: '#EF4444',
                borderWidth: 1,
                borderColor: isDark ? AppColors.surfaceDark : Colors.white,
              }}
            />
          )}
        </Pressable>
        <View style={{ width: px(18) }} />
        <Pressable
          hitSlop={10}
          onPress={() => goTab(RouteNames.profile)}
          style={[
            { width: px(68), height: px(68), borderRadius: px(34), alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
            { backgroundColor: isDark ? AppColors.surfaceDark : Colors.white },
            shadow(0.15, 8, 2),
          ]}
        >
          {avatarUrl.length > 0 ? (
            <ExpoImage source={{ uri: avatarUrl }} contentFit="cover" style={{ width: '100%', height: '100%' }} />
          ) : (
            <Icon name="person_outline_rounded" color={ink} size={px(40)} />
          )}
        </Pressable>
      </View>
  );

  /** How far the search pill reaches up into the header. */
  const searchOverlap = px(56);
  // Sticky search geometry: the bar starts at its place in the page (its top is
  // searchOverlap above the measured slot) and docks just under the status bar.
  const pinnedTop = insets.top + 8;
  const pinTravel = Math.max(1, searchY - searchOverlap - pinnedTop);
  // A fixed, tall header (68% of the width below the status bar); each banner covers it.
  const headerBannerHeight = insets.top + screenWidth * 0.68;
  // Christmas bell: hangs just under the profile button at the end of the
  // address row (row top insets.top + 14, button 68 wide, 28 from the edge).
  const christmasBell = { top: insets.top + px(14 + 68 + 6), centreFromRight: px(28 + 34), size: px(80) };

  /**
   * 1. Header: the promotional banners fill it edge to edge, from under the
   * status bar down to the search pill, with the address row over the top.
   * Without any banner it falls back to the plain orange-wave header.
   */
  const hero =
    headerBanners.length > 0 ? (
      <View style={{ height: headerBannerHeight }}>
        <PromoBannerCarousel
          banners={headerBanners}
          onBannerTap={openOfferBanner}
          bleedHeight={headerBannerHeight}
          dotsBottom={searchOverlap + px(16)}
        />
        {/* Darkens the top so the status bar and the address row read over any banner. */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0)']}
          locations={[0, 0.55, 1]}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + px(150) }}
        />
        {christmas && (
          <ChristmasHeaderFx width={screenWidth} height={headerBannerHeight} bell={christmasBell} bottomInset={searchOverlap + px(8)} />
        )}
        <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + px(14), left: 0, right: 0 }}>
          {headerTopRow}
        </View>
      </View>
    ) : (
      <View
        style={{ overflow: 'hidden', paddingTop: insets.top + px(14), paddingBottom: px(64) }}
        onLayout={(e) => {
          const hgt = Math.round(e.nativeEvent.layout.height);
          if (hgt !== heroMeasured) setHeroMeasured(hgt);
        }}
      >
        <LinearGradient
          colors={isDark ? [AppColors.backgroundDark, AppColors.backgroundDark] : [AppColors.primaryTint, AppColors.primaryTint, '#FFFFFF']}
          locations={[0, 0.45, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.7, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {heroMeasured > 0 && (
          <Svg width={screenWidth} height={heroMeasured} style={StyleSheet.absoluteFill}>
            <Defs>
              <SvgGradient id="wave" x1="0" y1="0.6" x2="1" y2="0.2">
                <Stop offset="0" stopColor={lerpColor(AppColors.primary, '#FF8A3D', 0.3)} />
                <Stop offset="1" stopColor={lerpColor(AppColors.primary, '#9A2400', 0.3)} />
              </SvgGradient>
            </Defs>
            <Path d={wavePath(screenWidth, heroMeasured)} fill="url(#wave)" />
          </Svg>
        )}
        {christmas && heroMeasured > 0 && (
          <ChristmasHeaderFx width={screenWidth} height={heroMeasured} bell={christmasBell} bottomInset={px(8)} />
        )}
        {headerTopRow}
      </View>
    );

  /** A small labelled switch in the search bar: VEG (pure-veg only) or NON-VEG. */
  const dietToggle = (
    label: string,
    on: boolean,
    color: string,
    onPress: () => void,
  ) => (
    <Pressable
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${label} mode`}
      onPress={onPress}
      style={{ alignItems: "center" }}
    >
      <Text
        style={{
          fontSize: px(21),
          lineHeight: px(26),
          fontWeight: "800",
          color: on ? color : muted,
          letterSpacing: 0.3,
        }}
      >
        {label}
      </Text>
      <View
        style={{
          width: px(84),
          height: px(42),
          borderRadius: px(21),
          padding: px(4),
          marginTop: px(5),
          justifyContent: "center",
          alignItems: on ? "flex-end" : "flex-start",
          backgroundColor: on ? color : palette.bg("#D1D5DB"),
        }}
      >
        <View
          style={{
            width: px(34),
            height: px(34),
            borderRadius: px(17),
            backgroundColor: Colors.white,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: px(14),
              height: px(14),
              borderRadius: px(7),
              backgroundColor: on ? color : "#9CA3AF",
            }}
          />
        </View>
      </View>
    </Pressable>
  );

  /** 2. Search bar overlapping the hero's bottom edge, with the Veg switch in its own box beside it. Opens the Search tab. */
  const renderSearchBar = (marginTop: number) => (
    <View
      style={{
        marginTop,
        marginHorizontal: px(33),
        flexDirection: "row",
        alignItems: "center",
      }}
    >
      <Pressable
        onPress={() => goTab(RouteNames.search)}
        style={[
          {
            flex: 1,
            height: px(112),
            borderRadius: px(18),
            flexDirection: "row",
            alignItems: "center",
            paddingLeft: px(26),
            paddingRight: px(22),
            backgroundColor: isDark ? AppColors.surfaceDark : Colors.white,
            borderWidth: isDark ? 1 : 0,
            borderColor: AppColors.borderDark,
          },
          shadow(0.1, 14, 3),
        ]}
      >
        {christmas && <SnowCap />}
        <Icon name="search_rounded" color={AppColors.primary} size={px(50)} />
        <View style={{ width: px(22) }} />
        <Text
          numberOfLines={1}
          style={{ flex: 1, fontSize: px(27), color: muted, fontWeight: "400" }}
        >
          Search for restaurants, dishes & cuisines
        </Text>
        <View
          style={{
            width: 1,
            height: px(48),
            backgroundColor: palette.bg("#E5E7EB"),
            marginLeft: px(10),
            marginRight: px(18),
          }}
        />
        <Pressable
          hitSlop={10}
          onPress={async () => {
            const spoken = await VoiceSearchDialog.show();
            if (
              spoken == null ||
              spoken.trim().length === 0 ||
              !mountedRef.current
            )
              return;
            goTab(buildLocation(RouteNames.search, { q: spoken.trim() }));
          }}
        >
          <Icon
            name="mic_none_rounded"
            color={AppColors.primary}
            size={px(46)}
          />
        </Pressable>
      </Pressable>
      <View style={{ width: px(16) }} />
      {/* Veg mode, like Zomato's: on shows only pure-veg restaurants, off shows all.
          The whole box toggles, not only the small switch. */}
      <Pressable
        onPress={() => setDiet("veg")}
        style={[
          {
            height: px(112),
            paddingHorizontal: px(28),
            borderRadius: px(18),
            justifyContent: "center",
            backgroundColor: isDark ? AppColors.surfaceDark : Colors.white,
            borderWidth: isDark ? 1 : 0,
            borderColor: AppColors.borderDark,
          },
          shadow(0.1, 14, 3),
        ]}
      >
        {christmas && <SnowCap />}
        {dietToggle("VEG", vegOnly, "#16A34A", () => setDiet("veg"))}
      </Pressable>
    </View>
  );

  /** Section title with an optional subtitle and an orange "See All →" link, in design pixels. */
  const sectionHeader = (opts: {
    title: string;
    subtitle?: string | null;
    action: string;
    onAction: () => void;
    leading?: React.ReactNode;
    spark?: boolean;
    titleSize?: number;
  }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: px(30) }}>
      {opts.leading}
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text
            numberOfLines={1}
            style={{ flexShrink: 1, fontSize: opts.titleSize ?? px(37), lineHeight: (opts.titleSize ?? px(37)) * 1.25, fontWeight: '600', color: ink }}
          >
            {opts.title}
          </Text>
          {opts.spark === true && <Spark color={AppColors.primary} size={px(34)} />}
        </View>
        {opts.subtitle != null && opts.subtitle.length > 0 && (
          <Text numberOfLines={1} style={{ fontSize: px(23), lineHeight: px(30), color: isDark ? muted : '#4B5563', fontWeight: '500' }}>
            {opts.subtitle}
          </Text>
        )}
      </View>
      <Pressable
        hitSlop={10}
        onPress={() => {
          Haptics.light();
          opts.onAction();
        }}
        style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: px(14) }}
      >
        <Text style={{ fontSize: px(25), fontWeight: '600', color: AppColors.primary }}>{opts.action}</Text>
        <View style={{ width: px(8) }} />
        <Icon name="arrow_forward_rounded" color={AppColors.primary} size={px(30)} />
      </Pressable>
    </View>
  );

  /** 3. Categories: rounded tiles, the selected one tinted. */
  const categoriesSection = (() => {
    const async = homeState.categories;
    const categories: CategoryModel[] = asDataValue(async) ?? [];
    if (categories.length === 0) {
      return async.isLoading ? (
        <SkeletonTileRow width={px(140)} height={px(140)} radius={20} inset={px(30)} />
      ) : null;
    }
    return (
      <View>
        {sectionHeader({ title: 'Categories', action: 'See All', spark: true, onAction: () => void router.push(RouteNames.allCategories) })}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: px(30), paddingTop: px(14), paddingBottom: px(10) }}
        >
          {/* "All" first: scrolls down to the full restaurant list on this page. */}
          {[null, ...categories].map((cat, index) => {
            const isSelected = selectedCategoryIndex === index;
            return (
              <Pressable
                key={cat == null ? 'all' : `${cat.id}_${index}`}
                onPress={() => {
                  Haptics.light();
                  setSelectedCategoryIndex(index);
                  if (cat == null) {
                    // Land the list's title just under the docked search bar.
                    scrollRef.current?.scrollToOffset({ offset: Math.max(0, allRestaurantsY - pinnedTop - px(140)), animated: true });
                    return;
                  }
                  openCategory(cat);
                }}
                // No card behind the tile: a square photo and its name.
                style={{
                  width: px(126),
                  // Room for a two-line name under the image.
                  height: px(182),
                  marginRight: px(14),
                  alignItems: 'center',
                }}
              >
                <View
                  style={{
                    width: px(120),
                    height: px(120),
                    borderRadius: px(20),
                    overflow: 'hidden',
                    // The selected one is ringed, now that there is no tinted card.
                    borderWidth: isSelected ? px(4) : 0,
                    borderColor: AppColors.primary,
                  }}
                >
                  {cat == null ? (
                    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.primary }}>
                      {christmas ? (
                        <Text style={{ fontSize: px(56), lineHeight: px(68) }}>🎄</Text>
                      ) : (
                        <Icon name="grid_view_rounded" color={Colors.white} size={px(50)} />
                      )}
                    </View>
                  ) : (
                    <SmartImage url={cat.imageUrl} category={ImageCategory.category} width={px(120)} height={px(120)} />
                  )}
                </View>
                <View style={{ flex: 1, justifyContent: 'center' }}>
                  <Text
                    numberOfLines={2}
                    style={{ textAlign: 'center', fontSize: px(21), fontWeight: isSelected ? '700' : '500', color: isSelected ? AppColors.primary : ink, lineHeight: px(24) }}
                  >
                    {cat == null ? 'All' : cat.name}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  })();

  /**
   * 3b. Recommended For You: dishes, not restaurants (client, Dec 2026). The
   * popular-dish feed, kept to restaurants that deliver here and are open
   * (the admin's recommended restaurants first), veg only in Veg mode. A tap
   * opens the dish's restaurant.
   */
  const recommendedSection = (() => {
    const open = (asDataValue(homeState.nearbyRestaurants) ?? []).filter(
      (r) => r.isOpen && r.isDeliverable,
    );
    const byId = new Map(open.map((r) => [r.id, r] as const));
    const picked = new Set(recommendedIds);
    const dishes = (asDataValue(homeState.popularFoods) ?? [])
      .filter((f) => byId.has(f.restaurantId) && (!vegOnly || f.isVeg))
      .sort(
        (a, b) =>
          Number(picked.has(b.restaurantId)) -
            Number(picked.has(a.restaurantId)) || b.rating - a.rating,
      )
      .slice(0, 20);
    if (dishes.length === 0) return null;

    return (
      <View>
        {sectionHeader({
          title: 'Recommended For You',
          action: 'View All',
          onAction: () => {
            const ids = new Set(dishes.map((f) => f.restaurantId));
            void router.push(
              RouteNames.homeFilter,
              new HomeFilterArgs({
                title: "Recommended For You",
                emptyMessage: "No recommended dishes near you right now.",
                matches: (r: RestaurantModel) => ids.has(r.id),
              }),
            );
          },
        })}
        <View style={{ height: px(20) }} />
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          // Two rows: each column holds two dishes.
          data={Array.from({ length: Math.ceil(dishes.length / 2) }, (_, c) =>
            dishes.slice(c * 2, c * 2 + 2),
          )}
          keyExtractor={(col) => col[0].id}
          contentContainerStyle={{ paddingHorizontal: px(30) }}
          ItemSeparatorComponent={() => <View style={{ width: px(22) }} />}
          renderItem={({ item: col }) => (
            <View style={{ rowGap: px(28) }}>
              {col.map((f) => dishCard(f, byId))}
            </View>
          )}
        />
      </View>
    );
  })();
  /** One dish in the Recommended rail. */
  function dishCard(f: FoodModel, byId: Map<string, RestaurantModel>) {
    const cardW = px(230);
    return (
      <Pressable
        key={f.id}
        onPress={() => openRestaurantDetail(byId.get(f.restaurantId))}
        style={{ width: cardW }}
      >
        <View
          style={{
            width: cardW,
            height: px(190),
            borderRadius: px(20),
            overflow: "hidden",
            backgroundColor: palette.bg("#F3F4F6"),
          }}
        >
          <SmartImage
            url={f.imageUrl}
            category={ImageCategory.food}
            fit="cover"
          />
        </View>
        <View style={{ height: px(10) }} />
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View
            style={{
              width: px(22),
              height: px(22),
              borderWidth: 1.2,
              borderColor: f.isVeg ? "#16A34A" : "#DC2626",
              borderRadius: 2,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <View
              style={{
                width: px(10),
                height: px(10),
                borderRadius: px(5),
                backgroundColor: f.isVeg ? "#16A34A" : "#DC2626",
              }}
            />
          </View>
          <View style={{ width: px(8) }} />
          <Text
            numberOfLines={1}
            style={{ flex: 1, fontSize: px(26), fontWeight: "700", color: ink }}
          >
            {f.name}
          </Text>
        </View>
        <Text
          numberOfLines={1}
          style={{ fontSize: px(22), color: muted, marginTop: px(2) }}
        >
          {byId.get(f.restaurantId)?.name ?? ""}
        </Text>
        <Text
          style={{
            fontSize: px(25),
            fontWeight: "800",
            color: ink,
            marginTop: px(4),
          }}
        >{`₹${Math.round(f.price)}`}</Text>
      </Pressable>
    );
  }

  /** Material ElevatedButton-style retry when the feed failed outright. */
  const loadFailure = (
    <View style={{ paddingHorizontal: w(32), paddingVertical: h(64), alignItems: 'center' }}>
      <Icon name="wifi_off_rounded" size={sp(56)} color={withAlpha(AppColors.primary, 0.35)} />
      <View style={{ height: h(16) }} />
      <Text style={{ textAlign: 'center', fontSize: sp(16), fontWeight: '800', color: ink }}>
        {`Couldn't load ${brandName}`}
      </Text>
      <View style={{ height: h(6) }} />
      <Text style={{ textAlign: 'center', fontSize: sp(13), color: muted }}>Check your internet connection and try again.</Text>
      <View style={{ height: h(20) }} />
      <Pressable
        onPress={() => void ref.read(homeViewModelProvider.notifier).loadHomeData({ isRefresh: true })}
        style={({ pressed }) => [
          {
            backgroundColor: AppColors.primary,
            paddingHorizontal: w(28),
            paddingVertical: h(12),
            borderRadius: r(12),
            opacity: pressed ? 0.9 : 1,
          },
          shadow(0.2, 2, 1),
        ]}
      >
        <Text style={{ color: Colors.white, fontWeight: '800' }}>Retry</Text>
      </Pressable>
    </View>
  );

  /**
   * 4. Banner carousel — the admin's hero banners, then any Home Promotion
   * banners. Hidden when the server has none.
   */
  /** Offer Banners ("Promotions Management → Offer Banners"). Hidden when there are none. */
  const offerBannersSection = (() => {
    const offerBanners = withoutClosedRestaurants(
      offerBannerList ?? [],
      asDataValue(homeState.nearbyRestaurants) ?? null,
    );
    if (offerBanners.length === 0) return null;
    return (
      <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
        <PromoBannerCarousel banners={offerBanners} onBannerTap={openOfferBanner} fullWidth aspect={16 / 9} />
      </View>
    );
  })();

  /** 5. Top Restaurants: two rows, three cards across, scrolling sideways. */
  // One row, two cards across, the rest one swipe away (a sliver of the third shows it scrolls).
  const topGap = px(21);
  const cardWidth = (screenWidth - px(30) * 2 - topGap) / 2.12;
  const topRestaurantsSection = (() => {
    const async = homeState.nearbyRestaurants;
    // A closed restaurant cannot take the order it is promoted for.
    const restaurants = (asDataValue(async) ?? []).filter((r) => r.isOpen && r.isDeliverable && vegPass(r));
    // Room for the free-delivery pill only when some card has one.
    // The card is drawn in 250-wide design units, so its height scales with its width.
    const cardHeight = (cardWidth / 250) * (restaurants.some((r) => r.freeDeliveryAbove != null) ? 242 : 212);
    if (restaurants.length === 0 && !async.isLoading) return null;


    return (
      <View>
        {sectionHeader({
          title: 'Top Restaurants',
          subtitle: cityName != null ? `Most loved restaurants in ${cityName}` : 'Most loved restaurants near you',
          action: 'View All',
          onAction: () =>
            void router.push(
              RouteNames.homeFilter,
              new HomeFilterArgs({
                title: 'Top Restaurants',
                emptyMessage: 'No top restaurants available near you right now.',
                matches: (r: RestaurantModel) => r.isOpen && r.isDeliverable,
              }),
            ),
        })}
        {async.isLoading && restaurants.length === 0 ? (
          <View style={{ height: cardHeight, overflow: 'hidden' }}>
            <SkeletonTileRow width={cardWidth} height={cardHeight * 0.82} count={3} inset={px(30)} />
          </View>
        ) : (
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={restaurants}
            keyExtractor={(r) => r.id}
            contentContainerStyle={{ paddingHorizontal: px(30), paddingTop: px(18), paddingBottom: px(12) }}
            ItemSeparatorComponent={() => <View style={{ width: topGap }} />}
            renderItem={({ item: rest, index }) => (
              <View style={{ width: cardWidth, height: cardHeight }}>
                <TopRestaurantCard
                  restaurant={rest}
                  index={index}
                  width={cardWidth}
                  onTap={() => openRestaurantDetail(rest)}
                />
              </View>
            )}
          />
        )}
      </View>
    );
  })();

  /** 6. Every restaurant near the customer: the heading here, the cards are the page's list rows. */
  const nearbyRestaurants = (asDataValue(homeState.nearbyRestaurants) ?? []).filter(
    (r, i, all) => vegPass(r) && all.findIndex((x) => x.id === r.id) === i,
  );
  const allRestaurantsSection = (() => {
    const async = homeState.nearbyRestaurants;
    const unfiltered = asDataValue(async) ?? [];
    const restaurants = nearbyRestaurants;
    if (restaurants.length === 0 && !async.isLoading) {
      // A diet filter hid everything: say so instead of a blank page.
      if ((vegOnly || nonVegOnly) && unfiltered.length > 0) {
        return (
          <View
            style={{
              alignItems: "center",
              paddingHorizontal: px(40),
              paddingVertical: px(40),
            }}
          >
            <Icon
              name="eco_rounded"
              color={vegOnly ? "#16A34A" : "#EF4444"}
              size={px(64)}
            />
            <View style={{ height: px(12) }} />
            <Text
              style={{
                textAlign: "center",
                fontSize: px(30),
                fontWeight: "700",
                color: ink,
              }}
            >
              {vegOnly
                ? "No pure veg restaurants near you"
                : "No non-veg restaurants near you"}
            </Text>
            <View style={{ height: px(6) }} />
            <Text
              style={{ textAlign: "center", fontSize: px(24), color: muted }}
            >
              {vegOnly
                ? "Turn off Veg mode to see all restaurants."
                : "Clear the Non-Veg filter to see all restaurants."}
            </Text>
          </View>
        );
      }
      return null;
    }

    return (
      <View>
        {sectionHeader({
          title: `${restaurants.length} Restaurants near you`,
          titleSize: px(38),
          subtitle: 'Explore restaurants close to your location',
          action: 'View All',
          leading: (
            <View style={{ width: px(44), alignItems: 'center', marginRight: px(12) }}>
              <Icon name="location_on_rounded" color={AppColors.primary} size={px(50)} />
              <View style={{ width: px(40), height: px(12), borderRadius: px(6), backgroundColor: palette.bg('#E5E7EB'), marginTop: -px(8) }} />
            </View>
          ),
          onAction: () =>
            void router.push(
              RouteNames.homeFilter,
              new HomeFilterArgs({
                title: 'Restaurants near you',
                emptyMessage: 'No restaurants near you right now.',
                matches: () => true,
              }),
            ),
        })}
        <View style={{ height: px(26) }} />
        {async.isLoading && restaurants.length === 0 && (
          <SkeletonRestaurants />
        )}
      </View>
    );
  })();

  return (
    <View style={{ flex: 1, backgroundColor: pageBg }}>
      <Animated.FlatList
        ref={scrollRef as any}
        data={nearbyRestaurants}
        keyExtractor={restaurantKey}
        renderItem={renderRestaurant}
        // Only the cards near the screen are mounted.
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        updateCellsBatchingPeriod={30}
        windowSize={7}
        removeClippedSubviews={false}
        alwaysBounceVertical
        refreshControl={refreshControl as any}
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
          listener: (e: any) => {
            const y = e.nativeEvent.contentOffset.y;
            setScrolledRef.current(y > insets.top);
            trackNav(y);
            notePageScroll();
          },
        })}
        ListHeaderComponent={
          <>
            {hero}
            {/* Keeps the search bar's place in the page; the visible bar is the
                sticky copy below, which starts exactly here. */}
            <View
              onLayout={(e) => setSearchY(e.nativeEvent.layout.y)}
              style={{ opacity: searchY > 0 ? 0 : 1 }}
              pointerEvents={searchY > 0 ? 'none' : 'auto'}
            >
              {renderSearchBar(-searchOverlap)}
            </View>
            <View style={{ height: px(28) }} />
            {homeFailed && loadFailure}
            {categoriesSection}
            {/* No categories: Recommended sits right under the search bar. */}
            {categoriesSection != null && <View style={{ height: sectionGap }} />}
            {recommendedSection}
            <View style={{ height: sectionGap }} />
            {topRestaurantsSection}
            {offerBannersSection}
            <View style={{ height: sectionGap }} />
            <View onLayout={(e) => setAllRestaurantsY(e.nativeEvent.layout.y)}>{allRestaurantsSection}</View>
          </>
        }
        // px(132): the bottom bar, which floats over this page.
        ListFooterComponent={<View style={{ height: (cartHasItems ? h(90) : h(24)) + px(132) }} />}
      />
      <HomeStatusChrome
        setScrolledRef={setScrolledRef}
        focused={isFocused}
        lightOnHero={headerBanners.length > 0}
        isDark={isDark}
        height={insets.top}
        color={pageBg}
      />
      {/* Sticky search: rides up with the page from its own place and stops
          under the status bar — one continuous motion, no pop-in. */}
      {searchY > 0 && (
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            transform: [
              {
                translateY: scrollY.interpolate({
                  inputRange: [0, pinTravel],
                  outputRange: [pinTravel, 0],
                  extrapolate: 'clamp',
                }),
              },
            ],
          }}
        >
          {/* The white band fades in over the last stretch before the bar docks. */}
          <Animated.View
            pointerEvents="none"
            style={[
              { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: pageBg },
              shadow(0.08, 8, 2),
              {
                opacity: scrollY.interpolate({
                  inputRange: [Math.max(0, pinTravel - 28), pinTravel],
                  outputRange: [0, 1],
                  extrapolate: 'clamp',
                }),
              },
            ]}
          />
          <View style={{ paddingTop: pinnedTop, paddingBottom: 10 }}>{renderSearchBar(0)}</View>
        </Animated.View>
      )}
    </View>
  );
}

// By restaurant only: with the position in the key, a list that came back in a
// new order rebuilt every card in the middle of a scroll.
const restaurantKey = (r: RestaurantModel) => r.id;
const renderRestaurant = ({ item }: { item: RestaurantModel }) => <RestaurantCard restaurant={item} />;

/** Status bar icons, and once the hero scrolls away a backing so content does not run under them. */
function HomeStatusChrome({
  setScrolledRef,
  focused,
  lightOnHero,
  isDark,
  height,
  color,
}: {
  setScrolledRef: React.MutableRefObject<(next: boolean) => void>;
  focused: boolean;
  lightOnHero: boolean;
  isDark: boolean;
  height: number;
  color: string;
}) {
  const [scrolled, setScrolled] = useState(false);
  setScrolledRef.current = setScrolled;
  return (
    <>
      {focused && (
        <StatusBar style={isDark || (lightOnHero && !scrolled) ? 'light' : 'dark'} backgroundColor="transparent" translucent />
      )}
      {scrolled && (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height, backgroundColor: color }}
        />
      )}
    </>
  );
}

/**
 * The orange wave behind the header: it covers the top-right corner and
 * sweeps down to the left third of the header's bottom edge.
 */
function wavePath(width: number, height: number): string {
  const p = (fx: number, fy: number) => `${(width * fx).toFixed(1)} ${(height * fy).toFixed(1)}`;
  return [
    `M ${p(0.55, 0)}`,
    `C ${p(0.51, 0.17)}, ${p(0.59, 0.36)}, ${p(0.55, 0.52)}`,
    `C ${p(0.52, 0.69)}, ${p(0.39, 0.75)}, ${p(0.37, 1)}`,
    `L ${p(1, 1)}`,
    `L ${p(1, 0)} Z`,
  ].join(' ');
}

/** Three short strokes fanning out — the accent beside headings. */
function Spark({ color, size }: { color: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={{ marginLeft: 4 }}>
      <Path d="M5 10 L9 3" stroke={color} strokeWidth={2.6} strokeLinecap="round" />
      <Path d="M10 13 L18 9" stroke={color} strokeWidth={2.6} strokeLinecap="round" />
      <Path d="M8 19 L15 18" stroke={color} strokeWidth={2.6} strokeLinecap="round" />
    </Svg>
  );
}

/** Keeps white header text legible over any banner photo. */
const _textShadow = { textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 };

const styles = StyleSheet.create({
  roundButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  unreadDot: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
  },
});
