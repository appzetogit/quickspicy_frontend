import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, {
  Easing,
  withTiming,
  type EntryAnimationsValues,
  type ExitAnimationsValues,
} from 'react-native-reanimated';
import { useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { AppColors, usePalette } from '../../branding/app_colors';
import { checkoutViewModelProvider } from '../../checkout/viewmodels/checkout_viewmodel';
import {
  offerConditions,
  offerHeadline,
  restaurantOffersProvider,
  showOfferDetailsSheet,
} from '../../offers/viewmodels/offers_viewmodel';

const _rotateInterval = 3500;
const _transition = 450;

/**
 * Matches the search bar's hint: the incoming line travels bottom -> centre
 * and the outgoing one, played in reverse, centre -> top.
 */
const _slide = 0.9;

const _incoming = (values: EntryAnimationsValues) => {
  'worklet';
  const cfg = { duration: _transition, easing: Easing.out(Easing.cubic) };
  return {
    initialValues: { opacity: 0, transform: [{ translateY: values.targetHeight * _slide }] },
    animations: { opacity: withTiming(1, cfg), transform: [{ translateY: withTiming(0, cfg) }] },
  };
};

const _outgoing = (values: ExitAnimationsValues) => {
  'worklet';
  const cfg = { duration: _transition, easing: Easing.in(Easing.cubic) };
  return {
    initialValues: { opacity: 1, transform: [{ translateY: 0 }] },
    animations: {
      opacity: withTiming(0, cfg),
      transform: [{ translateY: withTiming(-values.currentHeight * _slide, cfg) }],
    },
  };
};

export interface OfferUnlockStripProps {
  restaurantId: string;
}

/**
 * The "Unlock Flat ₹120 OFF — add items worth ₹29 more" bar that sits above
 * the View Cart button on a restaurant page.
 *
 * Every line is the server's own wording: [offerHeadline] for the headline and
 * [offerConditions] for the rules, or the live `couponError` once the customer
 * has actually applied that code. Nothing about eligibility is worked out here.
 * Renders nothing when the restaurant has no live offers.
 */
export function OfferUnlockStrip({ restaurantId }: OfferUnlockStripProps) {
  const palette = usePalette();
  const [index, setIndex] = useState(0);
  /**
   * Held while the customer is touching the strip or reading the details
   * sheet, so the offer they tapped is the one they get — and so a half-read
   * line does not slide away mid-glance.
   */
  const [paused, setPausedState] = useState(false);
  const mounted = useRef(true);
  const opening = useRef(false);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const offersAsync = useWatch(restaurantOffersProvider(restaurantId));
  const offers: Record<string, any>[] = offersAsync.kind === 'data' ? (offersAsync.value ?? []) : [];
  const checkout = useWatch(checkoutViewModelProvider);

  // Only runs while there is more than one offer to cycle between.
  const offerCount = offers.length;
  useEffect(() => {
    if (offerCount <= 1 || paused) return;
    const t = setInterval(() => {
      if (!mounted.current) return;
      setIndex((i) => i + 1);
    }, _rotateInterval);
    return () => clearInterval(t);
  }, [offerCount, paused]);

  const _setPaused = (value: boolean) => {
    if (!mounted.current) return;
    setPausedState(value);
  };

  const _openDetails = async (offer: Record<string, any>) => {
    Haptics.light();
    opening.current = true;
    _setPaused(true);
    await showOfferDetailsSheet(offer);
    opening.current = false;
    _setPaused(false);
  };

  if (offers.length === 0) return null;

  const offer = offers[index % offers.length];
  const code = (offer['couponCode'] ?? '').toString();

  // The cart's own coupon error wins when this is the code they applied:
  // it is the server's live verdict ("Add ₹149 more to use this coupon"),
  // where `conditions` only states the rule in the abstract.
  const isAppliedCode = code.length > 0 && checkout.couponCode === code;
  const liveError = isAppliedCode ? checkout.couponError : null;

  const headline = `Unlock ${offerHeadline(offer)}`;
  const hint = liveError ?? offerConditions(offer);

  return (
    <Pressable
      onPress={() => void _openDetails(offer)}
      // Hold the rotation from the moment the finger lands, so the offer that
      // opens is the one that was on screen when they reached for it.
      onPressIn={() => _setPaused(true)}
      onPressOut={() =>
        setTimeout(() => {
          if (!opening.current) _setPaused(false);
        }, 0)
      }
    >
      {/* Deeper fill, full-strength border and a soft glow: on the palest tint
          this strip sank into the page and went unnoticed. */}
      <View
        style={{
          paddingHorizontal: 14,
          paddingVertical: 12,
          backgroundColor: palette.bg(AppColors.primaryTintStrong),
          borderRadius: 14,
          borderWidth: 1.4,
          borderColor: AppColors.primary,
          shadowColor: AppColors.primary,
          shadowOpacity: 0.18,
          shadowRadius: 5,
          shadowOffset: { width: 0, height: 3 },
          elevation: 4,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 15,
            backgroundColor: AppColors.primaryAlpha(0.22),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="percent_rounded" size={16} color={AppColors.primaryDeep} />
        </View>
        <View style={{ width: 10 }} />
        <View style={{ flex: 1, overflow: 'hidden', justifyContent: 'center' }}>
          {/* Left-aligned so the lines don't drift to centre mid-slide. */}
          <Animated.View key={index} entering={index === 0 ? undefined : _incoming} exiting={_outgoing}>
            <Text
              numberOfLines={1}
              style={{
                fontSize: 13.5,
                fontWeight: '900',
                letterSpacing: 0.1,
                color: palette.fg(AppColors.primaryDeepText),
              }}
            >
              {headline}
            </Text>
            <View style={{ height: 2 }} />
            <Text numberOfLines={1} style={{ fontSize: 11.5, fontWeight: '600', color: palette.fg('#475569') }}>
              {hint}
            </Text>
          </Animated.View>
        </View>
        {offers.length > 1 && (
          <>
            <View style={{ width: 8 }} />
            <Text style={{ fontSize: 10, fontWeight: '800', color: palette.fg('#94A3B8') }}>
              {`${(index % offers.length) + 1}/${offers.length}`}
            </Text>
          </>
        )}
        <View style={{ width: 4 }} />
        <Icon name="chevron_right_rounded" size={20} color={AppColors.primaryDeep} />
      </View>
    </Pressable>
  );
}
