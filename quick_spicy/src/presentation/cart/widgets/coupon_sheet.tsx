import React, { useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Line, Path } from 'react-native-svg';

import { offerConditions, offerHeadline, offersProvider, restaurantOffersProvider, showOfferDetailsSheet } from '../../offers/viewmodels/offers_viewmodel';
import { cartViewModelProvider } from '../viewmodels/cart_viewmodel';
import { orderRewardsProvider } from '../../offers/viewmodels/order_rewards_viewmodel';
import { OrderRewardsSection } from '../../offers/widgets/order_rewards_section';
import { Haptics } from '../../../core/utils/haptics';
import { rupees } from '../../../core/utils/money';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { checkoutViewModelProvider } from '../../checkout/viewmodels/checkout_viewmodel';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { showModalBottomSheet, useOverlayClose } from '../../../ui/overlay';
import { Text, TextInput } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';

export class CouponSheet {
  private constructor() {}

  static show(): Promise<void> {
    return showModalBottomSheet<void>({
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: 'transparent',
      borderRadius: 0,
      builder: () => <CouponSheetBody />,
    }).then(() => undefined);
  }
}

type Coupon = {
  code: string;
  discount: string;
  subtitle: string;
  isFirstOrderOnly: boolean;
  raw: Record<string, any>;
};

/// Live coupons from `GET /food/restaurant/offers`. No fallback: an empty
/// list here means the user genuinely has no coupons to apply.
function couponsFrom(raw: Record<string, any>[]): Coupon[] {
  return raw
    .map((o) => {
      // headline/conditions verbatim from the server — the same wording it
      // uses in the cart and on the bill. Composing our own from
      // discountValue would silently drop the "up to ₹60" cap.
      const conditions = offerConditions(o);
      return {
        code: String(o['couponCode'] ?? o['code'] ?? ''),
        discount: offerHeadline(o),
        subtitle: conditions,
        isFirstOrderOnly: o['isFirstOrderOnly'] === true,
        raw: o,
      };
    })
    .filter((c) => c.code.length > 0);
}

function CouponSheetBody() {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  // The sheet host's own measure (not useWindowDimensions, which Android
  // shrinks for the keyboard), so this matches the host's max height.
  const screenH = Dimensions.get('window').height;
  // With the keyboard up a fixed 88% sheet no longer fits: on iOS it was
  // pushed up past the top and took the promo field with it; on Android its
  // lower half was clipped. Shrink to the space left above the keyboard.
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setKeyboard(e.endCoordinates.height));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const sheetH = keyboard > 0 ? Math.min(screenH * 0.88, screenH - keyboard - insets.top - 8) : screenH * 0.88;
  const ref = useProviderRef();
  const pop = useOverlayClose();
  const isDark = theme.isDark;
  const primaryTeal = AppColors.primary;

  const [promo, setPromo] = useState('');
  const hasInputText = promo.trim().length > 0;

  const checkout = useWatch(checkoutViewModelProvider);
  // Asked for the cart's restaurant: the server then knows the zone, and
  // lists zone- or restaurant-limited codes that a bare request leaves out.
  const cartRestaurantId = useWatch(cartViewModelProvider).items[0]?.food.restaurantId ?? '';
  const offersAsync = useWatch(cartRestaurantId ? restaurantOffersProvider(cartRestaurantId) : offersProvider);
  const rawOffers: Record<string, any>[] = offersAsync.value ?? [];
  // The customer's first/second/third-order rewards, with their state (used,
  // expired, unavailable) and a copy button. Codes shown there are not listed
  // again among the general offers.
  const rewards = useWatch(orderRewardsProvider).value ?? [];
  const rewardCodes = new Set(rewards.map((r) => r.couponCode));
  const coupons = couponsFrom(rawOffers.map((e) => ({ ...e }))).filter((c) => !rewardCodes.has(c.code));

  /// Applies the code against the real order and only reports success once the
  /// server has actually granted it.
  const applyCoupon = async (code: string) => {
    Haptics.medium();
    const { ok, message } = await ref.read(checkoutViewModelProvider.notifier).applyCoupon(code);
    if (message.length === 0) return;
    if (ok) {
      AppSnackbar.success(message);
      pop();
    } else {
      // The server writes these for customers; show it exactly.
      AppSnackbar.error(message);
    }
  };

  const ink = isDark ? Colors.white : palette.fg('#0F172A');
  const muted = isDark ? palette.fg('#94A3B8') : palette.fg('#64748B');
  const cardBg = isDark ? palette.bg('#1E293B') : palette.bg(Colors.white);
  const cardBorder = isDark ? palette.line('#334155') : palette.line('#E2E8F0');

  // ---- 1. Enter Promocode Input Row + Apply Button -------------------------
  const enterPromocodeRow = (
    <View
      style={{
        height: 48,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: cardBg,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: cardBorder,
      }}
    >
      <View style={{ width: 14 }} />
      <Icon name="local_offer_outlined" color={primaryTeal} size={18} />
      <View style={{ width: 10 }} />
      <View style={{ flex: 1 }}>
        <TextInput
          value={promo}
          onChangeText={setPromo}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={() => {
            if (promo.trim().length > 0) void applyCoupon(promo.trim());
          }}
          placeholder="Enter Promocode"
          placeholderTextColor={palette.fg('#94A3B8')}
          style={{
            fontSize: promo.length === 0 ? 13 : 13.5,
            color: ink,
            fontWeight: promo.length === 0 ? '500' : '600',
            letterSpacing: promo.length === 0 ? 0 : 0.5,
            padding: 0,
            margin: 0,
          }}
        />
      </View>
      {hasInputText && (
        <Pressable onPress={() => setPromo('')}>
          <View style={{ paddingHorizontal: 6 }}>
            <Icon name="cancel" size={18} color={palette.fg('#CBD5E1')} />
          </View>
        </Pressable>
      )}
      <Pressable
        onPress={() => {
          const text = promo.trim();
          if (text.length > 0) {
            void applyCoupon(text);
          } else {
            Haptics.light();
          }
        }}
      >
        <View
          style={{
            // 48 tall, squeezed to the 46 inside the 1px border as in Flutter.
            height: 46,
            paddingHorizontal: 24,
            backgroundColor: primaryTeal,
            borderTopRightRadius: 9,
            borderBottomRightRadius: 9,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: '800', color: Colors.white }}>Apply</Text>
        </View>
      </Pressable>
    </View>
  );

  // ---- 2. Applied codes, one row each ---------------------------------------
  const appliedCodeBanner = (checkout.pricing?.appliedCoupons ?? []).map((offer) => (
    <View
      key={offer.code}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 8,
        paddingHorizontal: 14,
        paddingVertical: 12,
        backgroundColor: cardBg,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: primaryTeal,
      }}
    >
      <Icon name="local_offer_outlined" color={primaryTeal} size={16} />
      <View style={{ width: 10 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 11.5, color: ink, fontWeight: '500' }}>
          {'Code '}
          <Text style={{ fontWeight: '900', color: primaryTeal }}>{offer.code}</Text>
          {' applied — you saved '}
          <Text style={{ fontWeight: '900', color: primaryTeal }}>{rupees(offer.discount + offer.deliveryDiscount)}</Text>
        </Text>
      </View>
      <Pressable hitSlop={8} onPress={() => void ref.read(checkoutViewModelProvider.notifier).removeCoupon(offer.code)}>
        <Text style={{ fontSize: 10, fontWeight: '900', color: primaryTeal, letterSpacing: 0.5 }}>REMOVE</Text>
      </Pressable>
    </View>
  ));

  // ---- 3. Best Offers for You Section & Ticket Cards ------------------------
  const bestOffersSection = (
    <View>
      <Text style={{ fontSize: 15, fontWeight: '900', color: ink }}>Best Offers for You</Text>
      <View style={{ height: 12 }} />
      {coupons.length === 0 && rewards.length === 0 && (
        <Text style={{ fontSize: 12.5, fontWeight: '600', color: muted }}>No offers available right now</Text>
      )}
      {coupons.map((c) => {
        const isSelected = checkout.couponCodes.includes(c.code);
        return (
          <CouponTicketCard
            key={c.code}
            code={c.code}
            discount={c.discount}
            subtitle={c.subtitle}
            isFirstOrderOnly={c.isFirstOrderOnly}
            isSelected={isSelected}
            isDark={isDark}
            primaryTeal={primaryTeal}
            raw={c.raw}
            // Only an attached code has a live verdict from the server; the
            // rest just show their conditions.
            reason={checkout.couponErrorFor(c.code)}
            onApply={() => void applyCoupon(c.code)}
          />
        );
      })}
    </View>
  );

  // ---- 4. For First Time Users — only when a real first-order coupon exists -
  const firstOrderCoupon = coupons.find((c) => c.isFirstOrderOnly === true) ?? null;
  const firstTimeUsersSection =
    firstOrderCoupon == null ? null : (
      <View>
        <Text style={{ fontSize: 15, fontWeight: '900', color: ink }}>For First Time Users</Text>
        <View style={{ height: 12 }} />
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            padding: 12,
            backgroundColor: cardBg,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: cardBorder,
          }}
        >
          {/* Gift Icon Box */}
          <View
            style={{
              width: 44,
              height: 44,
              backgroundColor: isDark ? withAlpha(primaryTeal, 0.2) : '#F7EBE6',
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="card_giftcard_rounded" color={primaryTeal} size={22} />
          </View>
          <View style={{ width: 12 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13.5, fontWeight: '900', color: primaryTeal, letterSpacing: 0.3 }}>
              {firstOrderCoupon.code}
            </Text>
            <View style={{ height: 2 }} />
            <Text style={{ fontSize: 11.5, fontWeight: '700', color: ink }}>{firstOrderCoupon.discount}</Text>
            <View style={{ height: 1 }} />
            <Text style={{ fontSize: 10.5, color: muted, fontWeight: '500' }}>{firstOrderCoupon.subtitle}</Text>
          </View>

          {/* Apply Button (Outlined) */}
          <Pressable onPress={() => void applyCoupon(firstOrderCoupon.code)}>
            <View
              style={{
                paddingHorizontal: 16,
                paddingVertical: 7,
                backgroundColor: palette.bg(Colors.white),
                borderRadius: 10,
                borderWidth: 1.2,
                borderColor: primaryTeal,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '900', color: primaryTeal }}>Apply</Text>
            </View>
          </Pressable>
        </View>
      </View>
    );

  // ---- 5. How it works Explainer Box ---------------------------------------
  const howItWorksBox = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        padding: 14,
        backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg('#FAF6F4'),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: cardBorder,
      }}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 16,
          backgroundColor: withAlpha(primaryTeal, 0.12),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="info_outline_rounded" color={primaryTeal} size={18} />
      </View>
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13, fontWeight: '900', color: ink }}>How it works?</Text>
        <View style={{ height: 2 }} />
        <Text style={{ fontSize: 11, color: muted, lineHeight: 11 * 1.3, fontWeight: '500' }}>
          Choose a code and apply it to your order. You can use up to two offers together, except the ones that work only on their own.
        </Text>
      </View>
      <View style={{ width: 8 }} />

      {/* Custom Shopping Bag + Tag Graphic */}
      <HowItWorksGraphic primaryTeal={primaryTeal} />
    </View>
  );

  return (
    <View
      style={{
        height: sheetH,
        // Gives way to the sheet frame when the window is shorter than sheetH (QA #35).
        flexShrink: 1,
        // Keeps the last row clear of the gesture bar the sheet extends under.
        paddingBottom: keyboard > 0 ? 0 : insets.bottom,
        backgroundColor: isDark ? palette.bg('#0F172A') : palette.bg(Colors.white),
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
      }}
    >
      {/* Drag handle bar */}
      <View style={{ alignItems: 'center' }}>
        <View
          style={{
            marginTop: 10,
            marginBottom: 12,
            width: 38,
            height: 4,
            backgroundColor: isDark ? palette.bg('#334155') : palette.bg('#CBD5E1'),
            borderRadius: 2,
          }}
        />
      </View>

      {/* Header Title & Close Button */}
      <View
        style={{
          paddingHorizontal: 18,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <View>
          <Text style={{ fontSize: 20, fontWeight: '900', color: ink, letterSpacing: -0.3 }}>Promocodes</Text>
          <View style={{ height: 2 }} />
          <Text style={{ fontSize: 12.5, color: muted, fontWeight: '500' }}>Save more on your order</Text>
        </View>

        {/* Floating Close Button */}
        <Pressable onPress={() => pop()}>
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg(Colors.white),
              borderWidth: 1,
              borderColor: cardBorder,
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: '#000',
              shadowOpacity: isDark ? 0.2 : 0.04,
              shadowRadius: 3,
              shadowOffset: { width: 0, height: 2 },
              elevation: 3,
            }}
          >
            <Icon name="close_rounded" color={primaryTeal} size={18} />
          </View>
        </Pressable>
      </View>

      <View style={{ height: 16 }} />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 18 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* 1. Enter Promocode Input Row + Apply Button */}
        {enterPromocodeRow}

        <View style={{ height: 12 }} />

        {/* 2. Applied Code Highlight Banner Box */}
        {appliedCodeBanner}

        <View style={{ height: 20 }} />

        {/* 3. Best Offers for You Section */}
        {rewards.length > 0 && (
          <View style={{ marginBottom: 20 }}>
            <OrderRewardsSection
              rewards={rewards}
              appliedCodes={(checkout.pricing?.appliedCoupons ?? []).map((c) => c.code)}
              onApply={(code) => void applyCoupon(code)}
            />
          </View>
        )}
        {bestOffersSection}

        <View style={{ height: 22 }} />

        {/* 4. For First Time Users Section */}
        {firstTimeUsersSection}

        <View style={{ height: 22 }} />

        {/* 5. How it works Explainer Box */}
        {howItWorksBox}

        <View style={{ height: 28 }} />
      </ScrollView>
    </View>
  );
}

const NOTCH_POSITION = 100.0;
const CARD_HEIGHT = 84.0;
const NOTCH_RADIUS = 6.0;

/// The ticket outline with top and bottom notches (_TicketClipper / _TicketBorderPainter).
function ticketPath(width: number, height: number): string {
  const n = NOTCH_POSITION;
  const r = NOTCH_RADIUS;
  // arcToPoint(clockwise: false) → SVG sweep-flag 0.
  return (
    `M 0 0 L ${n - r} 0 A ${r} ${r} 0 0 0 ${n + r} 0 L ${width} 0 L ${width} ${height} ` +
    `L ${n + r} ${height} A ${r} ${r} 0 0 0 ${n - r} ${height} L 0 ${height} Z`
  );
}

function CouponTicketCard({
  code,
  discount,
  subtitle,
  isFirstOrderOnly,
  isSelected,
  isDark,
  primaryTeal,
  raw,
  reason,
  onApply,
}: {
  code: string;
  discount: string;
  subtitle: string;
  isFirstOrderOnly: boolean;
  isSelected: boolean;
  isDark: boolean;
  primaryTeal: string;
  raw: Record<string, any>;
  reason?: string | null;
  onApply: () => void;
}) {
  const palette = usePalette();
  const [width, setWidth] = useState(0);

  // Custom Vertical Dashed Line (_DashedLinePainter).
  const dashes: number[] = [];
  for (let startY = 4; startY < CARD_HEIGHT - 4; startY += 4 + 3) dashes.push(startY);

  return (
    <Pressable
      onPress={() => {
        Haptics.light();
        onApply();
      }}
    >
      <View
        style={{ marginBottom: 12, height: CARD_HEIGHT }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      >
        {/* Custom Clipped Ticket Background & Border */}
        {width > 0 && (
          <Svg width={width} height={CARD_HEIGHT} style={{ position: 'absolute', left: 0, top: 0 }}>
            <Path
              d={ticketPath(width, CARD_HEIGHT)}
              fill={isDark ? palette.bg('#1E293B') : palette.bg(Colors.white)}
            />
            <Path
              d={ticketPath(width, CARD_HEIGHT)}
              fill="none"
              stroke={isDark ? '#334155' : '#E2E8F0'}
              strokeWidth={1.0}
            />
          </Svg>
        )}

        {/* Content inside the ticket card */}
        <View style={{ flexDirection: 'row', height: CARD_HEIGHT }}>
          {/* Left Ticket Code Box */}
          <View
            style={{
              width: NOTCH_POSITION,
              height: CARD_HEIGHT,
              backgroundColor: isDark ? palette.bg('#2E1911') : palette.bg('#F7EBE6'),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{ fontSize: 18, fontWeight: '900', color: primaryTeal, letterSpacing: 0.5, textAlign: 'center' }}
            >
              {code}
            </Text>
          </View>

          {/* Dashed Vertical Separator Line */}
          <Svg width={1} height={CARD_HEIGHT}>
            {dashes.map((y) => (
              <Line
                key={y}
                x1={0.5}
                y1={y}
                x2={0.5}
                y2={y + 4}
                stroke={withAlpha(primaryTeal, 0.4)}
                strokeWidth={1.2}
              />
            ))}
          </Svg>

          {/* Right Details Column */}
          <View
            style={{
              flex: 1,
              paddingLeft: 12,
              paddingTop: 8,
              paddingRight: 12,
              paddingBottom: 6,
              justifyContent: 'center',
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontSize: 14.5, fontWeight: '900', color: isDark ? Colors.white : palette.fg('#0F172A') }}>
                {discount}
              </Text>

              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {isFirstOrderOnly && (
                  <>
                    <View
                      style={{
                        paddingHorizontal: 6,
                        paddingVertical: 2,
                        backgroundColor: palette.bg(Colors.white),
                        borderRadius: 4,
                        borderWidth: 1,
                        borderColor: primaryTeal,
                      }}
                    >
                      <Text style={{ fontSize: 8.5, fontWeight: '900', color: primaryTeal, letterSpacing: 0.3 }}>
                        FIRST ORDER
                      </Text>
                    </View>
                    <View style={{ width: 8 }} />
                  </>
                )}

                {/* Radio Selection Indicator Button */}
                <View
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    borderWidth: 1.8,
                    borderColor: isSelected ? primaryTeal : isDark ? '#475569' : '#CBD5E1',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {isSelected && (
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: primaryTeal }} />
                  )}
                </View>
              </View>
            </View>

            <View style={{ height: 2 }} />
            {/* Backend terms text is free-form; a second line overflows this
                fixed-height ticket. Full text is in the details sheet. */}
            <Text
              numberOfLines={1}
              style={{
                fontSize: 11,
                color: isDark ? palette.fg('#94A3B8') : palette.fg('#64748B'),
                fontWeight: '500',
              }}
            >
              {subtitle}
            </Text>

            <View style={{ height: 6 }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              {/* Only the attached code gets a pill, carrying the server's live
                  refusal. The conditions already sit on the line above. */}
              {reason != null ? (
                <View style={{ flexShrink: 1 }}>
                  <View
                    style={{
                      alignSelf: 'flex-start',
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      backgroundColor: palette.bg(AppColors.primaryTintStrong),
                      borderRadius: 4,
                    }}
                  >
                    <Text numberOfLines={1} style={{ fontSize: 9.5, fontWeight: '800', color: palette.fg(AppColors.primaryDeep) }}>
                      {reason}
                    </Text>
                  </View>
                </View>
              ) : (
                <View />
              )}
              <View style={{ width: 6 }} />

              <Pressable onPress={() => void showOfferDetailsSheet(raw)}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ fontSize: 10, fontWeight: '700', color: primaryTeal }}>View details</Text>
                  <View style={{ width: 1 }} />
                  <Icon name="keyboard_arrow_down_rounded" size={13} color={primaryTeal} />
                </View>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/// Custom Vector Illustration for "How it works?"
function HowItWorksGraphic({ primaryTeal }: { primaryTeal: string }) {
  const palette = usePalette();
  return (
    <View style={{ width: 48, height: 48 }}>
      {/* Sparkle stars */}
      <Text style={{ position: 'absolute', top: 2, left: 4, fontSize: 9, color: withAlpha(primaryTeal, 0.6) }}>✦</Text>
      <Text style={{ position: 'absolute', bottom: 4, right: 2, fontSize: 8, color: withAlpha(primaryTeal, 0.6) }}>
        ✨
      </Text>

      {/* Shopping bag container */}
      <View
        style={{
          position: 'absolute',
          right: 0,
          bottom: 2,
          width: 32,
          height: 34,
          backgroundColor: palette.bg('#F7EBE6'),
          borderRadius: 8,
          borderWidth: 1,
          borderColor: withAlpha(primaryTeal, 0.3),
        }}
      />

      {/* Discount Tag */}
      <View
        style={{
          position: 'absolute',
          left: 2,
          top: 10,
          width: 26,
          height: 30,
          backgroundColor: primaryTeal,
          borderRadius: 6,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ rotate: '-0.2rad' }],
        }}
      >
        <Text style={{ color: Colors.white, fontWeight: '900', fontSize: 14 }}>%</Text>
      </View>
    </View>
  );
}
