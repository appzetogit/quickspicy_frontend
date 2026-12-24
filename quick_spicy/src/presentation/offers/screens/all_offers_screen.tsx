import * as Clipboard from 'expo-clipboard';
import React, { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useScrollToTop } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Line, Path } from 'react-native-svg';
import { SkeletonBanner } from '../../common_widgets/skeleton_loading';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { cartViewModelProvider } from '../../cart/viewmodels/cart_viewmodel';
import { CouponSheet } from '../../cart/widgets/coupon_sheet';
import { checkoutViewModelProvider } from '../../checkout/viewmodels/checkout_viewmodel';
import { AppRefreshIndicator } from '../../common_widgets/app_refresh_indicator';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { FreeDeliveryProgressCard } from '../../common_widgets/free_delivery_progress_card';
import { homeViewModelProvider } from '../../home/viewmodels/home_viewmodel';
import { RouteNames } from '../../navigation/route_names';
import { offerConditions, offerHeadline, offersProvider, showOfferDetailsSheet } from '../viewmodels/offers_viewmodel';
import { orderRewardsProvider } from '../viewmodels/order_rewards_viewmodel';
import { OrderRewardsSection } from '../widgets/order_rewards_section';

const CATEGORY_NAMES = ['All Offers', 'Bank Offers', 'Free Delivery', 'New User', 'Top Brands', 'Combo Offers'];

export function AllOffersScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const [selectedCategoryIndex, setSelectedCategoryIndex] = useState(0); // 0: All Offers
  const scrollRef = useRef<ScrollView>(null);
  useScrollToTop(scrollRef);
  /** Y of the "More Savings" list, which "View All" scrolls to. */
  const allOffersY = useRef(0);

  const homeState = useWatch(homeViewModelProvider);
  const cart = useWatch(cartViewModelProvider);
  const checkout = useWatch(checkoutViewModelProvider);
  const offersAsync = useWatch(offersProvider);
  const rewards = useWatch(orderRewardsProvider).value ?? [];
  // The tab stays loaded: a reward used on an order since then must not still read "Available".
  useFocusEffect(useCallback(() => ref.invalidate(orderRewardsProvider), [ref]));
  // An unlocked reward has its own section; it is not listed twice.
  const rewardCodes = new Set(rewards.map((r) => r.couponCode));
  const allOffers: Record<string, any>[] = (offersAsync.value ?? []).filter((o) => !rewardCodes.has(String(o['couponCode'] ?? '')));

  /**
   * Whether an offer belongs in the chosen coupon category. The admin's own
   * `category` wins when the server sends one; otherwise it is read from the
   * offer's fields and wording.
   */
  const inCategory = (o: Record<string, any>): boolean => matchesCategory(o, selectedCategoryIndex);

  function matchesCategory(o: Record<string, any>, categoryIndex: number): boolean {
    if (categoryIndex === 0) return true;
    const wanted = CATEGORY_NAMES[categoryIndex].toLowerCase();
    const explicit = `${o['category'] ?? o['offerCategory'] ?? ''}`.toLowerCase();
    if (explicit.length > 0) return explicit.replace(/_/g, ' ').includes(wanted.split(' ')[0]);
    const text = `${o['title'] ?? ''} ${o['headline'] ?? ''} ${o['description'] ?? ''}`.toLowerCase();
    switch (categoryIndex) {
      case 1:
        return o['paymentMethod'] != null || o['bank'] != null || /bank|card|upi|hdfc|icici|sbi|axis|kotak/.test(text);
      case 2:
        return `${o['discountType']}`.includes('free') || text.includes('free delivery');
      case 3:
        return (
          o['isFirstOrderOnly'] === true ||
          o['newToRestaurantOnly'] === true ||
          `${o['customerScope']}`.includes('new') ||
          text.includes('new user') ||
          text.includes('first order')
        );
      case 4:
        return `${o['restaurantScope']}` !== 'all' || (Array.isArray(o['restaurantIds']) && o['restaurantIds'].length > 0);
      case 5:
        return text.includes('combo');
      default:
        return true;
    }
  }

  const showAllOffers = async () => {
    Haptics.light();
    setSelectedCategoryIndex(0);
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));
    scrollRef.current?.scrollTo({ y: allOffersY.current, animated: true });
  };

  const restaurantFor = (restaurantId: string | null | undefined): RestaurantModel | null => {
    if (restaurantId == null || restaurantId.length === 0) return null;
    const nearby: RestaurantModel[] = homeState.nearbyRestaurants.value ?? [];
    for (const r of nearby) {
      if (r.id === restaurantId) return r;
    }
    return null;
  };

  /**
   * Applies a code against the real order and reports only what the server
   * actually granted — same path as the coupon sheet.
   */
  const applyOfferCode = async (code: string) => {
    if (code.length === 0) return;
    Haptics.light();
    if (ref.read(cartViewModelProvider).items.length === 0) {
      AppSnackbar.error(`Add items to your cart before applying ${code}`);
      return;
    }
    const { ok, message } = await ref.read(checkoutViewModelProvider.notifier).applyCoupon(code);
    if (message.length === 0) return;
    if (ok) AppSnackbar.success(message);
    else AppSnackbar.error(message);
  };

  const muted = isDark ? palette.fg('#94A3B8') : palette.fg('#64748B');
  const ink = isDark ? Colors.white : palette.fg('#0F172A');

  // ---- 1. Top header -------------------------------------------------------------
  const topHeader = (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 12,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          onPress={() => {
            Haptics.light();
            if (router.canPop()) router.pop();
            else router.go(RouteNames.home);
          }}
        >
          <View
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg('#F7EBE6'),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="arrow_back_rounded" color={AppColors.primary} size={20} />
          </View>
        </Pressable>
        <View style={{ width: 14 }} />
        <Text style={{ fontSize: 20, fontWeight: '900', color: ink, letterSpacing: -0.4 }}>Offers & Coupons</Text>
      </View>

      {/* My Coupons Button */}
      <Pressable
        onPress={() => {
          Haptics.light();
          void CouponSheet.show();
        }}
      >
        <View
          style={[
            {
              paddingHorizontal: 12,
              paddingVertical: 6,
              backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg(Colors.white),
              borderRadius: 12,
              borderWidth: 1,
              borderColor: isDark ? palette.line('#334155') : palette.line('#E2E8F0'),
              flexDirection: 'row',
              alignItems: 'center',
            },
            !isDark && {
              shadowColor: '#000',
              shadowOpacity: 0.03,
              shadowRadius: 2,
              shadowOffset: { width: 0, height: 2 },
              elevation: 1,
            },
          ]}
        >
          <Icon name="confirmation_number_outlined" size={14} color={AppColors.primary} />
          <View style={{ width: 5 }} />
          <Text style={{ fontSize: 12, fontWeight: '800', color: ink }}>My Coupons</Text>
        </View>
      </Pressable>
    </View>
  );

  // ---- 2. Free delivery card (only with a real threshold) ----------------------------
  const threshold = restaurantFor(cart.restaurantId)?.freeDeliveryAbove;
  const freeDeliveryCard =
    threshold == null || threshold <= 0 ? null : (
      <FreeDeliveryProgressCard subtotal={cart.subtotal} threshold={threshold} />
    );

  // ---- 3. Best offers carousel -------------------------------------------------------
  const offerCards = allOffers.map((o) => {
    const code = String(o['couponCode'] ?? o['code'] ?? '');
    // A bank offer is one tied to a bank or payment method on the server, not one whose code happens to say BANK.
    const bank = o['paymentMethod'] != null || o['bank'] != null;
    return {
      tag: bank ? 'BANK OFFER' : 'SPECIAL',
      tagColor: bank ? AppColors.primaryDeep : '#16A34A',
      tagBg: bank ? '#FFEDD5' : '#DCFCE7',
      title: offerHeadline(o),
      subtitle1: '',
      subtitle2: offerConditions(o),
      code,
      bgColor: bank ? '#FFF7ED' : '#F0FDF4',
      validity: validityLabel(o),
      raw: o,
      reason: checkout.couponErrorFor(code),
    };
  });

  const bestOffersSection = (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ fontSize: 16, fontWeight: '900', color: ink }}>Best Offers for You </Text>
          <Text style={{ fontSize: 16 }}>🎉</Text>
        </View>
        <Pressable onPress={() => void showAllOffers()} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ fontSize: 12.5, fontWeight: '800', color: AppColors.primary }}>View All</Text>
          <View style={{ width: 2 }} />
          <Icon name="chevron_right_rounded" color={AppColors.primary} size={16} />
        </Pressable>
      </View>
      <View style={{ height: 12 }} />
      {offerCards.length === 0 ? (
        <Text style={{ fontSize: 12.5, fontWeight: '600', color: muted }}>No offers available right now</Text>
      ) : (
        <FlatList
          horizontal
          style={{ height: 195 }}
          showsHorizontalScrollIndicator={false}
          data={offerCards}
          keyExtractor={(_, i) => String(i)}
          renderItem={({ item: card }) => (
            <Pressable onPress={() => void applyOfferCode(card.code)}>
              <View
                style={{
                  width: 138,
                  height: 195,
                  marginRight: 10,
                  padding: 12,
                  backgroundColor: card.bgColor,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: withAlpha(card.tagColor, 0.25),
                }}
              >
                <View style={{ alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, backgroundColor: card.tagBg, borderRadius: 4 }}>
                  <Text style={{ fontSize: 8.5, fontWeight: '900', color: card.tagColor }}>{card.tag}</Text>
                </View>
                <View style={{ height: 8 }} />
                {/* The server headline carries the cap ("50% OFF up to ₹60"), so it is bounded. */}
                <Text numberOfLines={2} style={{ fontSize: 17, fontWeight: '900', color: card.tagColor, lineHeight: 17 * 1.1 }}>
                  {card.title}
                </Text>
                {card.subtitle1.length > 0 && (
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: ink }}>{card.subtitle1}</Text>
                )}
                <Text numberOfLines={2} style={{ fontSize: 10, color: muted, fontWeight: '500' }}>
                  {card.subtitle2}
                </Text>

                <View style={{ flex: 1 }} />

                {/* Dotted Coupon Box with COPY */}
                <Pressable
                  onPress={() => {
                    Haptics.light();
                    void Clipboard.setStringAsync(card.code);
                    AppSnackbar.success(`Code ${card.code} copied!`);
                  }}
                >
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 6,
                      backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg(Colors.white),
                      borderRadius: 6,
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '900', color: ink }}>{card.code}</Text>
                    <Text style={{ fontSize: 9.5, fontWeight: '900', color: card.tagColor }}>COPY</Text>
                    <DashedRect color={withAlpha(card.tagColor, 0.4)} />
                  </View>
                </Pressable>

                <View style={{ height: 6 }} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 9.5, color: muted, fontWeight: '500' }}>{card.validity}</Text>
                  <Pressable onPress={() => void showOfferDetailsSheet(card.raw)}>
                    <Icon
                      name="info_outline_rounded"
                      size={14}
                      color={card.reason != null ? palette.fg(AppColors.primaryDeep) : isDark ? '#64748B' : '#94A3B8'}
                    />
                  </Pressable>
                </View>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );

  // ---- 4. Top coupon categories -----------------------------------------------------------
  const categories = [
    { name: 'All Offers', icon: 'local_offer_outlined' },
    { name: 'Bank Offers', icon: 'credit_card_rounded' },
    { name: 'Free Delivery', icon: 'directions_bike_rounded' },
    { name: 'New User', icon: 'person_outline_rounded' },
    { name: 'Top Brands', icon: 'star_border_rounded' },
    { name: 'Combo Offers', icon: 'card_giftcard_rounded' },
  ];
  const topCategoriesSection = (
    <View>
      <Text style={{ fontSize: 16, fontWeight: '900', color: ink }}>Top Coupon Categories</Text>
      <View style={{ height: 12 }} />
      <View style={{ flexDirection: 'row' }}>
        {categories.map((cat, index) => {
          // Only categories the live offers actually fill; "All Offers" always.
          if (index > 0 && !allOffers.some((o) => matchesCategory(o, index))) return null;
          const isSelected = selectedCategoryIndex === index;
          const tint = isSelected ? AppColors.primary : isDark ? '#94A3B8' : '#475569';
          return (
            <Pressable
              key={cat.name}
              // A sixth of the row each, so a row with only a few categories stays left-aligned instead of stretching.
              style={{ width: `${100 / categories.length}%`, alignItems: 'center' }}
              onPress={() => {
                Haptics.light();
                setSelectedCategoryIndex(index);
              }}
            >
              <View
                style={{
                  width: 52,
                  height: 52,
                  backgroundColor: isSelected
                    ? isDark
                      ? withAlpha(AppColors.primary, 0.18)
                      : '#F7EBE6'
                    : isDark
                      ? '#1E293B'
                      : Colors.white,
                  borderRadius: 14,
                  borderWidth: isSelected ? 1.5 : 1,
                  borderColor: isSelected ? AppColors.primary : isDark ? '#334155' : '#E2E8F0',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name={cat.icon} color={tint} size={22} />
              </View>
              <View style={{ height: 6 }} />
              <View style={{ paddingHorizontal: 2, alignSelf: 'stretch', alignItems: 'center' }}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.5}
                  style={{ fontSize: 10, fontWeight: isSelected ? '900' : '600', color: tint }}
                >
                  {cat.name}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  // ---- 5. More savings list ------------------------------------------------------------------
  const themes: [string, string, string, string][] = [
    ['#16A34A', '#DCFCE7', '#F0FDF4', '#064E3B'],
    ['#EA580C', '#FFEDD5', '#FFF7ED', '#7C2D12'],
    ['#7C3AED', '#EDE9FE', '#F5F3FF', '#4C1D95'],
  ];
  const listCoupons = allOffers.filter(inCategory).map((o, i) => {
    const [leftColor, tagBg, lightBg, darkBg] = themes[i % themes.length];
    const dv = typeof o['discountValue'] === 'number' ? (o['discountValue'] as number).toFixed(0) : '';
    const leftTitle = o['discountType'] === 'free_delivery' ? 'FREE\nDEL.' : dv.length === 0 ? 'OFFER' : o['discountType'] === 'percentage' ? `${dv}%\nOFF` : `₹${dv}\nOFF`;
    const code = String(o['couponCode'] ?? '');
    return {
      leftTitle,
      leftBg: isDark ? withAlpha(darkBg, 0.3) : lightBg,
      leftColor,
      tag: eligibilityTag(o),
      tagBg,
      tagColor: leftColor,
      title: offerHeadline(o),
      subtitle: offerConditions(o),
      minSpend: '',
      code,
      validity: validityLabel(o),
      raw: o,
      reason: checkout.couponErrorFor(code),
    };
  });

  const NOTCH = 75;
  const CARD_H = 92;

  const moreSavingsSection = (
    <View onLayout={(e: LayoutChangeEvent) => (allOffersY.current = e.nativeEvent.layout.y)}>
      <Text style={{ fontSize: 16, fontWeight: '900', color: ink }}>More Savings for You</Text>
      <View style={{ height: 12 }} />
      {listCoupons.length === 0 && (
        <Text style={{ fontSize: 12.5, fontWeight: '600', color: muted }}>
          {selectedCategoryIndex === 0 ? 'No offers available right now' : `No ${CATEGORY_NAMES[selectedCategoryIndex]} right now`}
        </Text>
      )}
      {listCoupons.map((c, i) => (
        <Pressable key={`${c.code}-${i}`} onPress={() => void applyOfferCode(c.code)}>
          <View style={{ marginBottom: 12, height: CARD_H }}>
            {/* Clipped Ticket Shape Background & Border */}
            <TicketShape
              notchPosition={NOTCH}
              height={CARD_H}
              fill={isDark ? palette.bg('#1E293B') : palette.bg(Colors.white)}
              stroke={isDark ? '#334155' : '#E2E8F0'}
            />
            <View style={{ flexDirection: 'row', height: CARD_H }}>
              {/* Left Ticket Code Box */}
              <View style={{ width: NOTCH, height: CARD_H, backgroundColor: c.leftBg, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ textAlign: 'center', fontSize: 16, fontWeight: '900', color: c.leftColor, lineHeight: 16 * 1.1 }}>
                  {c.leftTitle}
                </Text>
              </View>
              {/* Dashed Line Separator */}
              <DashedLine color={withAlpha(c.leftColor, 0.3)} height={CARD_H} />
              <View style={{ width: 10 }} />
              {/* Middle Details Column */}
              <View style={{ flex: 1, paddingVertical: 8, justifyContent: 'center' }}>
                <View style={{ alignSelf: 'flex-start', paddingHorizontal: 5, paddingVertical: 1.5, backgroundColor: c.tagBg, borderRadius: 4 }}>
                  <Text style={{ fontSize: 8.5, fontWeight: '900', color: c.tagColor }}>{c.tag}</Text>
                </View>
                <View style={{ height: 3 }} />
                <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '900', color: ink }}>
                  {c.title}
                </Text>
                <View style={{ height: 1 }} />
                {/* Conditions run long; the ticket is a fixed 92px. Full text is in the details sheet. */}
                <Text numberOfLines={1} style={{ fontSize: 10.5, color: muted, fontWeight: '500' }}>
                  {c.subtitle}
                </Text>
                {/* The reason replaces the max-discount line rather than stacking under it. */}
                {c.reason != null ? (
                  <>
                    <View style={{ height: 1 }} />
                    <Text numberOfLines={1} style={{ fontSize: 9.5, color: palette.fg(AppColors.primaryDeep), fontWeight: '700' }}>
                      {c.reason}
                    </Text>
                  </>
                ) : c.minSpend.length > 0 ? (
                  <>
                    <View style={{ height: 1 }} />
                    <Text
                      style={{ fontSize: 9.5, color: isDark ? palette.fg('#64748B') : palette.fg('#94A3B8'), fontWeight: '500' }}
                    >
                      {c.minSpend}
                    </Text>
                  </>
                ) : null}
              </View>
              <View style={{ width: 6 }} />
              {/* Right Code Box & Validity Column */}
              <View style={{ paddingRight: 12, paddingTop: 8, paddingBottom: 8, alignItems: 'flex-end', justifyContent: 'center' }}>
                <Pressable
                  onPress={() => {
                    Haptics.light();
                    void Clipboard.setStringAsync(c.code);
                    AppSnackbar.success(`Code ${c.code} copied!`);
                  }}
                >
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      backgroundColor: isDark ? palette.bg('#0F172A') : palette.bg(Colors.white),
                      borderRadius: 6,
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: '900', color: ink }}>{c.code}</Text>
                    <Text style={{ fontSize: 8.5, fontWeight: '900', color: c.leftColor }}>COPY</Text>
                    <DashedRect color={withAlpha(c.leftColor, 0.4)} />
                  </View>
                </Pressable>
                <View style={{ height: 6 }} />
                <Pressable onPress={() => void showOfferDetailsSheet(c.raw)} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ fontSize: 9, color: muted, fontWeight: '500' }}>{c.validity}</Text>
                  <View style={{ width: 1 }} />
                  <Icon
                    name="keyboard_arrow_down_rounded"
                    size={13}
                    color={c.reason != null ? palette.fg(AppColors.primaryDeep) : isDark ? '#64748B' : '#94A3B8'}
                  />
                </Pressable>
              </View>
            </View>
          </View>
        </Pressable>
      ))}
    </View>
  );

  const noOffers = allOffers.length === 0;
  const emptyState = (
    <View style={{ alignItems: 'center', paddingHorizontal: 24, paddingTop: 48, paddingBottom: 24 }}>
      {offersAsync.isLoading ? (
        <View style={{ alignSelf: 'stretch' }}>
          <SkeletonBanner />
          <View style={{ height: 16 }} />
          <SkeletonBanner />
        </View>
      ) : (
        <>
          <View
            style={{
              width: 112,
              height: 112,
              borderRadius: 56,
              backgroundColor: isDark ? withAlpha(AppColors.primary, 0.15) : '#FFF1EA',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name={offersAsync.hasError ? 'wifi_off_rounded' : 'local_offer_outlined'} color={AppColors.primary} size={52} />
          </View>
          <View style={{ height: 20 }} />
          <Text style={{ fontSize: 19, fontWeight: '900', color: ink, textAlign: 'center' }}>
            {offersAsync.hasError ? "Couldn't load offers" : 'No offers right now'}
          </Text>
          <View style={{ height: 8 }} />
          <Text style={{ fontSize: 13.5, lineHeight: 20, fontWeight: '500', color: muted, textAlign: 'center', maxWidth: 280 }}>
            {offersAsync.hasError
              ? 'Check your internet connection and try again.'
              : 'New coupons and deals will show up here. Check back soon — or pull down to refresh.'}
          </Text>
          <View style={{ height: 24 }} />
          <Pressable
            onPress={() => {
              Haptics.light();
              if (offersAsync.hasError) ref.invalidate(offersProvider);
              else router.go(RouteNames.home);
            }}
            style={{ paddingHorizontal: 28, height: 46, borderRadius: 23, backgroundColor: AppColors.primary, justifyContent: 'center' }}
          >
            <Text style={{ fontSize: 14.5, fontWeight: '800', color: Colors.white }}>
              {offersAsync.hasError ? 'Try again' : 'Explore restaurants'}
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#FAFDFF'), paddingTop: insets.top }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {/* 1. Top Header Row: Back Button, Title, My Coupons Button */}
      {topHeader}
      <View style={{ flex: 1 }}>
        <AppRefreshIndicator
          onRefresh={async () => {
            ref.invalidate(offersProvider);
            ref.invalidate(orderRewardsProvider);
            await ref.read(offersProvider.future);
          }}
        >
          <ScrollView ref={scrollRef} alwaysBounceVertical contentContainerStyle={{ paddingHorizontal: 16 }}>
            <View style={{ height: 12 }} />
            {/* 2. Free Delivery Progress Card */}
            {freeDeliveryCard}
            {rewards.length > 0 && (
              <View style={{ marginTop: 20 }}>
                <OrderRewardsSection
                  rewards={rewards}
                  appliedCodes={(checkout.pricing?.appliedCoupons ?? []).map((c) => c.code)}
                  onApply={(code) => void applyOfferCode(code)}
                />
              </View>
            )}
            {noOffers ? (
              rewards.length === 0 ? emptyState : null
            ) : (
              <>
                <View style={{ height: 20 }} />
                {/* 3. "Best Offers for You 🎉" Carousel */}
                {bestOffersSection}
                <View style={{ height: 24 }} />
                {/* 4. "Top Coupon Categories" Grid */}
                {topCategoriesSection}
                <View style={{ height: 24 }} />
                {/* 5. "More Savings for You" List Cards */}
                {moreSavingsSection}
                <View style={{ height: 20 }} />
              </>
            )}
            {/* 7. Trust / Value Badges Row */}
            <View style={{ height: 28 }} />
          </ScrollView>
        </AppRefreshIndicator>
      </View>
    </View>
  );
}

/** Measures its parent (absolute fill) and reports the size. */
function useSize(): [{ width: number; height: number }, (e: LayoutChangeEvent) => void] {
  const [size, setSize] = useState({ width: 0, height: 0 });
  return [size, (e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })];
}

/** Dashed border for coupon code boxes (dash 3, gap 2, stroke 1). */
function DashedRect({ color }: { color: string }) {
  const [size, onLayout] = useSize();
  const { width, height } = size;
  const lines: React.ReactNode[] = [];
  const dash = 3;
  const gap = 2;
  if (width > 0 && height > 0) {
    for (let x = 0; x < width; x += dash + gap) {
      lines.push(<Line key={`t${x}`} x1={x} y1={0} x2={x + dash} y2={0} stroke={color} strokeWidth={1} />);
      lines.push(<Line key={`b${x}`} x1={x} y1={height} x2={x + dash} y2={height} stroke={color} strokeWidth={1} />);
    }
    for (let y = 0; y < height; y += dash + gap) {
      lines.push(<Line key={`l${y}`} x1={0} y1={y} x2={0} y2={y + dash} stroke={color} strokeWidth={1} />);
      lines.push(<Line key={`r${y}`} x1={width} y1={y} x2={width} y2={y + dash} stroke={color} strokeWidth={1} />);
    }
  }
  return (
    <View pointerEvents="none" onLayout={onLayout} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
      {width > 0 && (
        <Svg width={width} height={height} style={{ overflow: 'visible' }}>
          {lines}
        </Svg>
      )}
    </View>
  );
}

/** Vertical dashed separator for coupon tickets (dash 4, gap 3, from y=4, stroke 1.2). */
function DashedLine({ color, height }: { color: string; height: number }) {
  const lines: React.ReactNode[] = [];
  for (let y = 4; y < height - 4; y += 4 + 3) {
    lines.push(<Line key={y} x1={0.6} y1={y} x2={0.6} y2={y + 4} stroke={color} strokeWidth={1.2} />);
  }
  return (
    <Svg width={1} height={height} style={{ overflow: 'visible' }}>
      {lines}
    </Svg>
  );
}

/** Ticket outline with top and bottom notches at [notchPosition] (radius 6). */
function ticketPath(notch: number, width: number, height: number): string {
  const rr = 6;
  return [
    'M0 0',
    `L${notch - rr} 0`,
    // arcToPoint clockwise:false → SVG sweep-flag 0
    `A${rr} ${rr} 0 0 0 ${notch + rr} 0`,
    `L${width} 0`,
    `L${width} ${height}`,
    `L${notch + rr} ${height}`,
    `A${rr} ${rr} 0 0 0 ${notch - rr} ${height}`,
    `L0 ${height}`,
    'Z',
  ].join(' ');
}

function TicketShape({ notchPosition, height, fill, stroke }: { notchPosition: number; height: number; fill: string; stroke: string }) {
  const [size, onLayout] = useSize();
  return (
    <View pointerEvents="none" onLayout={onLayout} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
      {size.width > 0 && (
        <Svg width={size.width} height={height}>
          <Path d={ticketPath(notchPosition, size.width, height)} fill={fill} stroke={stroke} strokeWidth={1} />
        </Svg>
      )}
    </View>
  );
}

/** "Valid till 5 Mar" from the offer's `endDate`. */
function validityLabel(o: Record<string, any>): string {
  const raw = o['endDate']?.toString();
  if (raw == null || raw.length === 0) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `Valid till ${d.getDate()} ${months[d.getMonth()]}`;
}

/** Who an offer is for, from the offer's own fields. */
function eligibilityTag(o: Record<string, any>): string {
  if (o['isFirstOrderOnly'] === true) return 'FIRST ORDER';
  if (o['newToRestaurantOnly'] === true) return 'NEW TO RESTAURANT';
  const scope = `${o['customerScope'] ?? ''}`.toLowerCase();
  if (scope.includes('new')) return 'NEW USERS';
  return 'ALL USERS';
}
