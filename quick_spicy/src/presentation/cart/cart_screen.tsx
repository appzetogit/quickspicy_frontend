import { rupees } from '../../core/utils/money';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useAppRefreshControl } from '../common_widgets/app_refresh_indicator';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, { Path } from 'react-native-svg';

import { restaurantByIdProvider } from '../../di/catalog_providers';
import { Haptics } from '../../core/utils/haptics';
import type { CartItemModel } from '../../data/models/cart_item_model';
import type { RestaurantModel } from '../../data/models/restaurant_model';
import { AppColors, Colors, usePalette, withAlpha } from '../branding/app_colors';
import { useAppTheme } from '../branding/app_theme';
import { ImageCategory, SmartImage } from '../common_widgets/smart_image';
import { homeViewModelProvider } from '../home/viewmodels/home_viewmodel';
import { RouteNames } from '../navigation/route_names';
import type { OrderPricing } from '../../data/models/order_pricing';
import { FeeInfoSheet } from '../checkout/widgets/fee_info_sheet';
import { checkoutViewModelProvider } from '../checkout/viewmodels/checkout_viewmodel';
import { cartViewModelProvider } from './viewmodels/cart_viewmodel';
import { CartRecommendationsSection } from './widgets/cart_recommendations_section';
import { CouponSheet } from './widgets/coupon_sheet';
import { CartAddonLines } from './widgets/cart_addon_lines';
import { FoodDetailSheet } from '../restaurant/widgets/food_detail_sheet';
import { addressViewModelProvider } from '../address/viewmodels/address_viewmodel';
import { exploringAddressProvider, exploringHereProvider } from '../home/viewmodels/user_location_provider';
import { AddressPickerSheet } from '../address/widgets/address_picker_sheet';
import { authViewModelProvider } from '../auth/viewmodels/auth_viewmodel';
import { AsyncData, Provider, useProviderRef, useWatch, type AsyncValue } from '../../core/state/riverpod';
import { buildLocation, router } from '../../ui/router';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';

/** Stand-in for "don't watch restaurantByIdProvider" (Flutter only watched it on a miss). */
const noRestaurantProvider = Provider<AsyncValue<RestaurantModel | null>>(() => new AsyncData(null));

/// The cart's restaurant from the already-loaded home list, or — not on Home
/// (opened from search, or the address changed) — from the server, so the
/// time shown is still the restaurant's own.
function useRestaurantFor(restaurantId: string | null): RestaurantModel | null {
  const nearbyAsync = useWatch(homeViewModelProvider.select((s) => s.nearbyRestaurants));
  const nearby: RestaurantModel[] = nearbyAsync.value ?? [];
  const valid = restaurantId != null && restaurantId.length > 0;
  const hit = valid ? (nearby.find((r) => r.id === restaurantId) ?? null) : null;
  const fetched = useWatch(valid && hit == null ? restaurantByIdProvider(restaurantId!) : noRestaurantProvider);
  if (!valid) return null;
  return hit ?? fetched.value ?? null;
}

function useRestaurantNameFor(restaurantId: string | null): string | null {
  const nearbyAsync = useWatch(homeViewModelProvider.select((s) => s.nearbyRestaurants));
  if (restaurantId == null || restaurantId.length === 0) return null;
  const nearby: RestaurantModel[] = nearbyAsync.value ?? [];
  for (const r of nearby) {
    if (r.id === restaurantId) return r.name;
  }
  return null;
}

export function CartScreen() {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const isDark = theme.isDark;
  const cart = useWatch(cartViewModelProvider);
  const checkout = useWatch(checkoutViewModelProvider);
  const restaurant = useRestaurantFor(cart.restaurantId);
  const restaurantName = useRestaurantNameFor(cart.restaurantId);
  const freeDeliveryAbove = restaurant?.freeDeliveryAbove ?? null;

  /// The bill breakdown under "To Pay", shown only when the customer opens it.
  const [billExpanded, setBillExpanded] = useState(false);
  // AppRefreshIndicator (hook form; the ScrollView is chosen conditionally below).
  const refreshControl = useAppRefreshControl(async () => {
    await ref.read(checkoutViewModelProvider.notifier).recalculate();
  });

  /// Line-item subtotal from cart state.
  const itemTotal = cart.subtotal;

  /// Server-calculated bill, shared with checkout.
  ///
  /// These were invented client-side (₹35 delivery, ₹20 packaging, free over
  /// ₹500) — none of which exist on this backend, whose fees come from distance
  /// bands plus tax and platform fee. The cart therefore quoted a total that
  /// disagreed with checkout. Reading CheckoutViewModel's pricing means both
  /// screens show the same `POST /food/orders/calculate` result by construction.
  const pricing: OrderPricing | null = checkout.pricing;

  /// True while the server bill is still in flight and nothing is cached.
  const pricingPending = pricing == null && checkout.isCalculating && checkout.error == null;

  /// Formats a server-owned amount, or an em dash before the bill arrives —
  /// never a guess.
  const amount = (v: number | null | undefined) => (v == null ? '—' : rupees(v));

  const deliveryFee = pricing?.deliveryFeeBeforeOffers ?? null;
  const packagingFee = pricing?.packagingFee ?? null;
  const platformFee = pricing?.platformFee ?? null;
  const tax = pricing?.tax ?? null;
  const toPayTotal = pricing?.total ?? null;

  /// Why the bill could not be worked out, in the server's words.
  ///
  /// Without this a failed `/orders/calculate` just left every figure as an em
  /// dash, with nothing to say what went wrong or any way to retry.
  const billError = checkout.pricing == null ? checkout.error : null;

  // Exploring by the phone's location: the bill is priced from there too.
  const exploring = useWatch(exploringHereProvider);
  useWatch(addressViewModelProvider);
  const defaultAddress = ref.read(addressViewModelProvider.notifier).defaultAddress;
  const exploringAddress = useWatch(exploringAddressProvider);

  // ---------------------------------------------------------------------------
  // 1. Top Navigation Header Row
  // ---------------------------------------------------------------------------
  const count = cart.totalQuantity;
  const topHeader = (
    <View style={{ paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center' }}>
      {/* Circular Teal Back Button */}
      <Pressable
        onPress={() => {
          Haptics.light();
          if (router.canPop()) {
            router.pop();
          } else {
            router.go(RouteNames.home);
          }
        }}
      >
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: withAlpha(palette.bg(AppColors.primary), 0.12),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="arrow_back_rounded" color={palette.fg(AppColors.primary)} size={20} />
        </View>
      </Pressable>
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 19, fontWeight: '900', color: palette.fg('#0F172A'), letterSpacing: -0.3 }}>
          Your Cart
        </Text>
        <View style={{ height: 1 }} />
        <Text numberOfLines={1} style={{ fontSize: 11.5, color: palette.fg('#64748B'), fontWeight: '500' }}>
          {`${count} item${count === 1 ? '' : 's'}${restaurantName == null ? '' : ' from '}`}
          {restaurantName != null && (
            <Text style={{ color: palette.fg(AppColors.primary), fontWeight: '800' }}>{restaurantName}</Text>
          )}
        </Text>
      </View>
    </View>
  );

  // ---------------------------------------------------------------------------
  // 2. Free Delivery Progress Banner Card
  //
  // The goal is the restaurant's own `freeDeliveryAbove`, the same figure the
  // home card advertises. No threshold configured means no banner — there is
  // no number to invent.
  // ---------------------------------------------------------------------------
  const buildFreeDeliveryCard = (subtotal: number, threshold: number) => {
    const needed = Math.min(Math.max(threshold - subtotal, 0.0), threshold);
    const progress = Math.min(Math.max(subtotal / threshold, 0.0), 1.0);
    const unlocked = needed <= 0;

    return (
      <View
        style={{
          padding: 12,
          backgroundColor: palette.bg('#F7EBE6'),
          borderRadius: 16,
          borderWidth: 1,
          borderColor: withAlpha(palette.line(AppColors.primary), 0.2),
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: withAlpha(palette.bg(AppColors.primary), 0.15),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="two_wheeler_rounded" color={palette.fg(AppColors.primary)} size={20} />
          </View>
          <View style={{ width: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 11.5, color: palette.fg('#0F172A'), fontWeight: '600' }}>
              {unlocked ? 'You unlocked' : `Add items worth ₹${needed.toFixed(0)} more to get`}
            </Text>
            <View style={{ height: 1 }} />
            <Text style={{ fontSize: 12.5, fontWeight: '900', color: palette.fg(AppColors.primary) }}>FREE DELIVERY</Text>
          </View>
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: palette.fg('#0F172A') }}>
            {unlocked ? 'Unlocked 🎉' : `₹${needed.toFixed(0)} to go`}
          </Text>
        </View>
        <View style={{ height: 10 }} />
        {/* Progress Line Bar */}
        <View style={{ height: 4, borderRadius: 4, overflow: 'hidden', backgroundColor: palette.bg('#CBD5E1') }}>
          <View style={{ height: 4, width: `${progress * 100}%`, backgroundColor: AppColors.primary }} />
        </View>
      </View>
    );
  };

  // ---------------------------------------------------------------------------
  // Empty Cart View
  // ---------------------------------------------------------------------------
  const emptyCart = (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ alignSelf: 'stretch', paddingHorizontal: 32, alignItems: 'center' }}>
        <View
          style={{
            width: 70,
            height: 70,
            borderRadius: 35,
            backgroundColor: withAlpha(palette.bg(AppColors.primary), 0.1),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="shopping_bag_outlined" size={32} color={palette.fg(AppColors.primary)} />
        </View>
        <View style={{ height: 16 }} />
        <Text style={{ fontSize: 17, fontWeight: '800', color: palette.fg('#0F172A') }}>Your cart is empty</Text>
        <View style={{ height: 6 }} />
        <Text style={{ fontSize: 13, color: palette.fg('#64748B'), textAlign: 'center' }}>
          Add dishes from a restaurant to get started.
        </Text>
        <View style={{ height: 20 }} />
        <Pressable
          onPress={() => router.go(RouteNames.home)}
          style={{
            // ElevatedButton theme minimumSize (∞, 56) still applies under styleFrom.
            alignSelf: 'stretch',
            minHeight: 56,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: palette.bg(AppColors.primary),
            paddingHorizontal: 28,
            paddingVertical: 12,
            borderRadius: 12,
          }}
        >
          <Text style={{ fontSize: 16, fontWeight: '800', letterSpacing: 0.5, color: Colors.white }}>
            Browse restaurants
          </Text>
        </Pressable>
      </View>
    </View>
  );

  // ---------------------------------------------------------------------------
  // 3. Cart Items List
  // ---------------------------------------------------------------------------
  const cartItemsList = (items: CartItemModel[]) => (
    <View>
      {items.map((item, i) => (
        <React.Fragment key={item.id}>
          {i > 0 && <View style={{ height: 10 }} />}
          <CartItemCard item={item} />
        </React.Fragment>
      ))}
    </View>
  );

  // ---------------------------------------------------------------------------
  // 5. Promo Code Banner Box
  //
  // A row per attached code: an applied one shows its saving, a refused one
  // shows the server's reason and stays attached, so it re-applies by itself
  // once the cart qualifies again. Each is removed on its own.
  // ---------------------------------------------------------------------------
  const buildPromoCodeBox = () => {
    const p = checkout.pricing;
    const codes = checkout.couponCodes;
    const openSheet = () => {
      Haptics.light();
      void CouponSheet.show();
    };
    const viewButton = (
      <Pressable onPress={openSheet}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 10,
            paddingVertical: 6,
            backgroundColor: palette.bg(Colors.white),
            borderRadius: 12,
            borderWidth: 1.2,
            borderColor: palette.line(AppColors.primary),
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: '800', color: palette.fg(AppColors.primary) }}>View Promocodes</Text>
          <View style={{ width: 2 }} />
          <Icon name="chevron_right_rounded" color={palette.fg(AppColors.primary)} size={16} />
        </View>
      </Pressable>
    );
    const row = (key: string, title: string, subtitle: string, warn: boolean, action: React.ReactNode) => (
      <View key={key} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            backgroundColor: withAlpha(palette.bg(AppColors.primary), 0.12),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="percent_rounded" color={palette.fg(AppColors.primary)} size={18} />
        </View>
        <View style={{ width: 12 }} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={{ fontSize: 13.5, fontWeight: '800', color: palette.fg('#0F172A') }}>
            {title}
          </Text>
          <View style={{ height: 2 }} />
          <Text
            numberOfLines={2}
            style={{ fontSize: 11, color: palette.fg(warn ? AppColors.primaryDeep : '#64748B'), fontWeight: '500' }}
          >
            {subtitle}
          </Text>
        </View>
        {action}
      </View>
    );

    const waiting = codes.some((code) => p?.appliedOffer(code) == null);
    // Offered only when it can work: never beside an offer that stands alone.
    const addMore = codes.length > 0 && !waiting && (p?.canAddOffer ?? false);
    return (
      <Pressable onPress={openSheet}>
        <View
          style={{
            padding: 12,
            rowGap: 12,
            backgroundColor: palette.bg(Colors.white),
            borderRadius: 16,
            borderWidth: 1,
            borderColor: waiting ? withAlpha(palette.line(AppColors.primaryDeep), 0.4) : '#E2E8F0',
          }}
        >
          {codes.length === 0 && row('none', 'Have a promo code?', 'Apply code & save more', false, viewButton)}
          {codes.map((code) => {
            const offer = p?.appliedOffer(code) ?? null;
            const subtitle =
              offer != null
                ? `You saved ${rupees(offer.discount + offer.deliveryDiscount)}${offer.deliveryDiscount > 0 ? ' on delivery' : ''}`
                : checkout.isCalculating
                  ? 'Checking…'
                  : (checkout.couponErrorFor(code) ?? 'This code is not valid for this order');
            const title = offer != null ? `${code} applied` : checkout.isCalculating ? code : `${code} not applied`;
            return row(
              code,
              title,
              subtitle,
              offer == null,
              <Pressable
                hitSlop={6}
                onPress={() => {
                  Haptics.light();
                  void ref.read(checkoutViewModelProvider.notifier).removeCoupon(code);
                }}
              >
                <View style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: '900', color: palette.fg('#EF4444') }}>REMOVE</Text>
                </View>
              </Pressable>,
            );
          })}
          {addMore && row('more', 'Add one more offer', 'You can use two offers on this order', false, viewButton)}
        </View>
      </Pressable>
    );
  };

  // ---------------------------------------------------------------------------
  // 6. Billing Summary Card
  // ---------------------------------------------------------------------------
  const billLabel = { fontSize: 11, color: palette.fg('#475569'), fontWeight: '600' as const };
  const billValue = { fontSize: 11, fontWeight: '800' as const, color: palette.fg('#0F172A') };

  const billingSummaryCard = (
    <View
      style={{
        padding: 14,
        backgroundColor: palette.bg('#F8FAFC'),
        borderRadius: 20,
        borderWidth: 1,
        borderColor: palette.line('#E2E8F0'),
      }}
    >
      {/* Full width now: the address moved to its own card below. */}
      <View style={{ alignSelf: 'stretch' }}>
        {/* Only the total until asked: tapping it opens the breakdown. */}
        <Pressable onPress={() => setBillExpanded((v) => !v)} style={{ borderRadius: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ fontSize: 12.5, fontWeight: '900', color: palette.fg(AppColors.primary) }}>To Pay</Text>
              <View style={{ width: 4 }} />
              <RotatingChevron turned={billExpanded} color={palette.fg(AppColors.primary)} />
            </View>
            <Text style={{ fontSize: 17, fontWeight: '900', color: palette.fg(AppColors.primary) }}>
              {pricingPending ? '…' : amount(toPayTotal)}
            </Text>
          </View>
        </Pressable>
        {billExpanded && (
          <>
            <View style={{ height: 8 }} />
            <View style={{ height: 1, justifyContent: 'center' }}>
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: palette.line('#CBD5E1') }} />
            </View>
            <View style={{ height: 8 }} />
            <View style={styles.rowBetween}>
              <Text style={billLabel}>Item Total</Text>
              <Text style={billValue}>{rupees(itemTotal)}</Text>
            </View>
            {cart.items.map((it) => (
              <CartAddonLines key={it.id} item={it} color={palette.fg('#64748B')} indent={8} fontSize={10.5} />
            ))}
            <View style={{ height: 3 }} />
            <View style={styles.rowBetween}>
              {/* Tap explains the charge; the "i" was drawn but inert. */}
              <Pressable
                onPress={() =>
                  void FeeInfoSheet.delivery({
                    pricing,
                    freeDeliveryAbove: restaurant?.freeDeliveryAbove ?? null,
                  })
                }
              >
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={billLabel}>
                    {(pricing?.deliverySurgeFee ?? 0) > 0 ? 'Delivery Fee (incl. surge) ' : 'Delivery Fee '}
                  </Text>
                  <Icon name="info_outline_rounded" size={11} color={palette.fg('#94A3B8')} />
                </View>
              </Pressable>
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '800',
                  color: deliveryFee === 0 ? palette.fg('#16A34A') : palette.fg('#0F172A'),
                }}
              >
                {deliveryFee === 0 ? 'FREE' : amount(deliveryFee)}
              </Text>
            </View>
            <View style={{ height: 3 }} />
            <View style={styles.rowBetween}>
              <Text style={billLabel}>Packaging Fee</Text>
              {/* Waived reads "FREE", like the delivery fee above. */}
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '800',
                  color: packagingFee === 0 ? palette.fg('#16A34A') : palette.fg('#0F172A'),
                }}
              >
                {packagingFee === 0 ? 'FREE' : amount(packagingFee)}
              </Text>
            </View>
            {/* Every charge the server applies gets a line — platform fee, tax
                and discount were missing, so the rows above never summed to "To Pay". */}
            {(platformFee ?? 0) > 0 && (
              <>
                <View style={{ height: 3 }} />
                <View style={styles.rowBetween}>
                  <Text style={billLabel}>Platform Fee</Text>
                  <Text style={billValue}>{amount(platformFee)}</Text>
                </View>
              </>
            )}
            {(tax ?? 0) > 0 && (
              <>
                <View style={{ height: 3 }} />
                <View style={styles.rowBetween}>
                  <Text style={billLabel}>Taxes & Charges</Text>
                  <Text style={billValue}>{amount(tax)}</Text>
                </View>
              </>
            )}
            {(pricing?.offerRows ?? []).map((row) => (
              <React.Fragment key={row.label}>
                <View style={{ height: 3 }} />
                <View style={styles.rowBetween}>
                  <Text style={billLabel}>{row.label}</Text>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: palette.fg('#16A34A') }}>{`-${amount(row.amount)}`}</Text>
                </View>
              </React.Fragment>
            ))}
            {(pricing?.roundOff ?? 0) > 0 && (
              <>
                <View style={{ height: 3 }} />
                <View style={styles.rowBetween}>
                  <Text style={billLabel}>Round off</Text>
                  <Text style={billValue}>{`-${amount(pricing?.roundOff)}`}</Text>
                </View>
              </>
            )}
          </>
        )}

        {/* The bill failed rather than being slow — say so, and offer the
            retry. Silent em dashes gave no clue and no way out. */}
        {billError != null && (
          <>
            <View style={{ height: 8 }} />
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <Icon name="error_outline_rounded" size={14} color={palette.fg(AppColors.primaryDeep)} />
              <View style={{ width: 6 }} />
              <View style={{ flex: 1 }}>
                <Text
                  numberOfLines={3}
                  style={{ fontSize: 10.5, fontWeight: '600', color: palette.fg('#7C2D12') }}
                >
                  {billError}
                </Text>
              </View>
              <View style={{ width: 6 }} />
              <Pressable
                onPress={() => {
                  Haptics.light();
                  void ref.read(checkoutViewModelProvider.notifier).recalculate();
                }}
              >
                <View style={{ paddingHorizontal: 4, paddingVertical: 2 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: '900', color: palette.fg(AppColors.primary) }}>RETRY</Text>
                </View>
              </Pressable>
            </View>
          </>
        )}
      </View>
    </View>
  );

  // ---------------------------------------------------------------------------
  // Where the order goes — its own card under the bill.
  // ---------------------------------------------------------------------------
  // The real saved address, label and street both. 'Home' was a literal here,
  // so every customer was told their order was going to a Home address they
  // may never have saved.
  const label = exploring
    ? 'Current location'
    : (defaultAddress?.title.length ?? 0) > 0
      ? defaultAddress!.title
      : 'Select address';
  const full: string = exploring ? (exploringAddress.value ?? '') : (defaultAddress?.fullAddress ?? '');

  // Real ETA for this cart's restaurant (it was hardcoded). The distance is
  // not shown here (client, Dec 2026).
  const etaText = (restaurant?.deliveryTime ?? '').length > 0 ? restaurant!.deliveryTime : '—';

  const deliverToCard = (
    <View
      style={{
        alignSelf: 'stretch',
        padding: 14,
        backgroundColor: palette.bg('#F8FAFC'),
        borderRadius: 20,
        borderWidth: 1,
        borderColor: palette.line('#E2E8F0'),
      }}
    >
      <Pressable
        onPress={() => {
          Haptics.light();
          void AddressPickerSheet.show();
        }}
      >
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 6,
            backgroundColor: palette.bg(Colors.white),
            borderRadius: 10,
            borderWidth: 1,
            borderColor: palette.line('#E2E8F0'),
            flexDirection: 'row',
            alignItems: 'flex-start',
          }}
        >
          <Icon name="two_wheeler_rounded" size={16} color={palette.fg(AppColors.primary)} />
          <View style={{ width: 6 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 9, color: palette.fg('#64748B'), fontWeight: '600' }}>Deliver to</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flexShrink: 1 }}>
                <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '800', color: palette.fg('#0F172A') }}>
                  {label}
                </Text>
              </View>
              <View style={{ width: 2 }} />
              <Icon name="keyboard_arrow_down_rounded" size={14} color={palette.fg('#0F172A')} />
            </View>
            {full.length > 0 && (
              <>
                <View style={{ height: 2 }} />
                <Text
                  numberOfLines={3}
                  style={{
                    fontSize: 9.5,
                    lineHeight: 9.5 * 1.25,
                    color: palette.fg('#64748B'),
                    fontWeight: '500',
                  }}
                >
                  {full}
                </Text>
              </>
            )}
          </View>
        </View>
      </Pressable>

      <View style={{ height: 10 }} />

      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name="card_giftcard_rounded" size={13} color={palette.fg('#475569')} />
        <View style={{ width: 3 }} />
        <Text style={{ fontSize: 9.5, fontWeight: '700', color: palette.fg('#475569') }}>{etaText}</Text>
      </View>
    </View>
  );

  // ---------------------------------------------------------------------------
  // 7. Bottom Checkout Action Bar
  // ---------------------------------------------------------------------------
  const bottomCheckoutBar = (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 10,
        backgroundColor: palette.bg(Colors.white),
        shadowColor: '#000',
        shadowOpacity: 0.06,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: -3 },
        elevation: 5,
      }}
    >
      <Pressable
        onPress={() => {
          Haptics.medium();
          // Ask to sign in here rather than letting them fill in checkout and
          // hit a 401 at the very last step.
          if (ref.read(authViewModelProvider).value == null) {
            void router.push(buildLocation(RouteNames.login, { from: RouteNames.checkout }));
            return;
          }
          void router.push(RouteNames.checkout);
        }}
      >
        <View
          style={{
            height: 48,
            backgroundColor: palette.bg(AppColors.primary),
            borderRadius: 14,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 14.5, fontWeight: '900', color: Colors.white }}>Proceed to Checkout</Text>
          <View style={{ width: 12 }} />
          <View style={{ width: 1, height: 16, backgroundColor: withAlpha(palette.bg(Colors.white), 0.4) }} />
          <View style={{ width: 12 }} />
          <Text style={{ fontSize: 15.5, fontWeight: '900', color: Colors.white }}>
            {pricingPending ? '…' : amount(toPayTotal)}
          </Text>
        </View>
      </Pressable>
    </View>
  );

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#FAFDFF'),
      }}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} translucent backgroundColor="transparent" />
      <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        {/* 1. Top Header Row: Back button, Title, Subtitle */}
        {topHeader}

        {cart.items.length === 0 ? (
          emptyCart
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 16.0 }}
            alwaysBounceVertical
            refreshControl={refreshControl}
          >
            <View style={{ height: 8 }} />

            {/* 2. Free Delivery Progress Banner Card */}
            {freeDeliveryAbove != null && freeDeliveryAbove > 0 && (
              <>
                {buildFreeDeliveryCard(itemTotal, freeDeliveryAbove)}
                <View style={{ height: 14 }} />
              </>
            )}

            {/* 3. Cart Items List */}
            {cartItemsList(cart.items)}

            <View style={{ height: 18 }} />

            {/* 4. "✨ You might also like" Recommendations Section */}
            <CartRecommendationsSection restaurantId={cart.restaurantId ?? ''} />

            <View style={{ height: 18 }} />

            {/* 5. Promo Code Banner Box */}
            {buildPromoCodeBox()}

            <View style={{ height: 18 }} />

            {/* 6. Bill, then where it is delivered */}
            {billingSummaryCard}

            <View style={{ height: 12 }} />

            {deliverToCard}

            <View style={{ height: 24 }} />
          </ScrollView>
        )}

        {/* 7. Bottom Checkout Action Bar */}
        {cart.items.length > 0 && bottomCheckoutBar}
      </View>
    </View>
  );
}

/** AnimatedRotation(turns: expanded ? 0.5 : 0, 200ms). */
function RotatingChevron({ turned, color }: { turned: boolean; color: string }) {
  const anim = useRef(new Animated.Value(turned ? 0.5 : 0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: turned ? 0.5 : 0,
      duration: 200,
      easing: Easing.linear,
      useNativeDriver: true,
    }).start();
  }, [turned, anim]);
  const rotate = anim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Icon name="keyboard_arrow_down_rounded" size={20} color={color} />
    </Animated.View>
  );
}

function CartItemCard({ item }: { item: CartItemModel }) {
  const palette = usePalette();
  const ref = useProviderRef();
  const food = item.food;
  const subtitleParts: string[] = [
    ...((item.selectedVariant ?? '').length > 0 ? [item.selectedVariant!] : []),
  ];
  // The size, else the description. Add-ons are not summed up here as
  // "Customised" / "(Add-on)": each one gets its own row below (QA #113, #223).
  const subtitle = subtitleParts.length > 0 ? subtitleParts.join(' • ') : food.description;

  const title = food.name;
  const price = rupees(item.totalPrice);
  const isVeg = food.isVeg;
  const isBestseller = food.isPopular;
  const count = item.quantity;
  const notifier = ref.read(cartViewModelProvider.notifier);

  const onIncrement = () => notifier.updateQuantity(item.id, count + 1);
  const onDecrement = () => notifier.updateQuantity(item.id, count - 1);

  return (
    <Pressable
      onPress={() => {
        Haptics.light();
        void FoodDetailSheet.show(food);
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          padding: 10,
          backgroundColor: palette.bg(Colors.white),
          borderRadius: 16,
          borderWidth: 1,
          borderColor: palette.line('#E2E8F0'),
          shadowColor: '#000',
          shadowOpacity: 0.03,
          shadowRadius: 3,
          shadowOffset: { width: 0, height: 2 },
          elevation: 3,
        }}
      >
        {/* Dish Image (72x72) */}
        <View style={{ width: 72, height: 72, borderRadius: 12, overflow: 'hidden' }}>
          <SmartImage url={food.imageUrl} category={ImageCategory.food} width={72} height={72} />
        </View>
        <View style={{ width: 12 }} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {/* Veg / Non-Veg Indicator */}
            <View
              style={{
                width: 12,
                height: 12,
                borderWidth: 1.2,
                borderColor: isVeg ? palette.line('#16A34A') : palette.line('#EF4444'),
                borderRadius: 2,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isVeg ? (
                <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: palette.bg('#16A34A') }} />
              ) : (
                <Svg width={6} height={6}>
                  {/* Custom Non-Veg Red Triangle */}
                  <Path d="M 3 0 L 6 6 L 0 6 Z" fill="#EF4444" />
                </Svg>
              )}
            </View>
            <View style={{ width: 6 }} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '800', color: palette.fg('#0F172A') }}>
                {title}
              </Text>
            </View>
            {isBestseller && (
              <>
                <View style={{ width: 4 }} />
                <View
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 1.5,
                    backgroundColor: palette.bg('#E0F2FE'),
                    borderRadius: 4,
                  }}
                >
                  <Text style={{ fontSize: 8.5, fontWeight: '800', color: palette.fg('#0284C7') }}>Bestseller</Text>
                </View>
              </>
            )}
          </View>
          {subtitle.length > 0 && (
            <>
              <View style={{ height: 2 }} />
              <Text numberOfLines={1} style={{ fontSize: 11, color: palette.fg('#64748B'), fontWeight: '500' }}>
                {subtitle}
              </Text>
            </>
          )}
          {/* Each add-on on its own line with its count and price. */}
          <CartAddonLines item={item} color={palette.fg('#64748B')} />
          <View style={{ height: 8 }} />
          <View style={styles.rowBetween}>
            <Text style={{ fontSize: 15, fontWeight: '900', color: palette.fg('#0F172A') }}>{price}</Text>

            {/* Quantity Counter Box (- 1 +) — consumes taps so the card's onTap doesn't fire. */}
            <Pressable onPress={() => {}}>
              <View
                style={{
                  height: 30,
                  paddingHorizontal: 8,
                  backgroundColor: palette.bg(Colors.white),
                  borderRadius: 8,
                  borderWidth: 1.2,
                  borderColor: palette.line(AppColors.primary),
                  flexDirection: 'row',
                  alignItems: 'center',
                }}
              >
                <Pressable
                  onPress={() => {
                    Haptics.light();
                    onDecrement();
                  }}
                  hitSlop={{ top: 8, bottom: 8 }}
                >
                  <Icon name="remove" size={14} color={palette.fg(AppColors.primary)} />
                </Pressable>
                <View style={{ paddingHorizontal: 10 }}>
                  <Text style={{ fontSize: 13, fontWeight: '900', color: palette.fg(AppColors.primary) }}>{`${count}`}</Text>
                </View>
                <Pressable
                  onPress={() => {
                    Haptics.light();
                    onIncrement();
                  }}
                  hitSlop={{ top: 8, bottom: 8 }}
                >
                  <Icon name="add" size={14} color={palette.fg(AppColors.primary)} />
                </Pressable>
              </View>
            </Pressable>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
