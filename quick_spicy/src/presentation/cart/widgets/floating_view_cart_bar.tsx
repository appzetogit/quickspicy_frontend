import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { useListen, useWatch } from '../../../core/state/riverpod';
import type { CartItemModel } from '../../../data/models/cart_item_model';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { cartViewModelProvider } from '../viewmodels/cart_viewmodel';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';

export interface FloatingViewCartBarProps {
  onTap: () => void;
  // How far from the bottom the bar sits when shown (hidden position follows
  // the same 144px slide-clear distance). Defaults to the Home Screen's
  // original hardcoded 24.0 so existing behavior there is unchanged; screens
  // with their own sticky bottom bar (e.g. Food Details) can raise this so
  // the two don't overlap.
  bottomOffset?: number;
}

/** What a `GlobalKey<FloatingViewCartBarState>` exposed: `bump()` and the flight anchor. */
export interface FloatingViewCartBarState {
  /** Plays the settle-bounce + glow-sweep animation once. */
  bump(): void;
  /// Flight target for the add-to-cart animation on this screen.
  readonly flightAnchorKey: React.RefObject<View>;
}

// ---- Flutter curves --------------------------------------------------------

const cEaseOut = Easing.bezier(0.0, 0.0, 0.58, 1.0);
const cEaseIn = Easing.bezier(0.42, 0.0, 1.0, 1.0);
const cEaseInOut = Easing.bezier(0.42, 0.0, 0.58, 1.0);
const cEaseOutBack = Easing.bezier(0.175, 0.885, 0.32, 1.275);
/** Flutter `Curves.elasticOut` (ElasticOutCurve, period 0.4). */
const elasticOut = (t: number) => {
  const period = 0.4;
  const s = period / 4.0;
  return Math.pow(2.0, -10 * t) * Math.sin(((t - s) * (Math.PI * 2.0)) / period) + 1.0;
};

/** Samples a 0..1 → value function into an interpolation table (TweenSequence on a controller). */
function sampled(fn: (t: number) => number, n = 60) {
  const inputRange: number[] = [];
  const outputRange: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    inputRange.push(t);
    outputRange.push(fn(t));
  }
  return { inputRange, outputRange };
}

/** TweenSequence: [begin, end, curve, weight][] evaluated at t. */
function sequence(items: Array<[number, number, (x: number) => number, number]>) {
  const total = items.reduce((s, i) => s + i[3], 0);
  return (t: number) => {
    let acc = 0;
    for (let k = 0; k < items.length; k++) {
      const [b, e, c, w] = items[k];
      const start = acc / total;
      const end = (acc + w) / total;
      if (t <= end || k === items.length - 1) {
        const local = end === start ? 1 : Math.max(0, Math.min(1, (t - start) / (end - start)));
        return b + (e - b) * c(local);
      }
      acc += w;
    }
    return items[items.length - 1][1];
  };
}

// Smooth settle bounce
const scaleTable = sampled(
  sequence([
    [1.0, 1.05, cEaseOut, 30],
    [1.05, 0.97, cEaseInOut, 30],
    [0.97, 1.0, cEaseOutBack, 40],
  ]),
);
// Glow Sweep moving from left (-0.5) to right (1.5)
const glowTable = sampled((t) => -0.5 + 2.0 * cEaseInOut(t));
// Localized 1.0 -> 1.08 -> 1.0 pulse on just the total-amount text.
const amountTable = sampled(
  sequence([
    [1.0, 1.08, cEaseOut, 50],
    [1.08, 1.0, cEaseIn, 50],
  ]),
);

/** `TweenAnimationBuilder<double>(tween: Tween(end: target))` — animates from the current value to each new target. */
function useTweenNumber(target: number, duration: number, easing: (t: number) => number): number {
  const [val, setVal] = useState(target);
  const anim = useRef(new Animated.Value(target)).current;
  const first = useRef(true);
  useEffect(() => {
    const id = anim.addListener(({ value }) => setVal(value));
    return () => anim.removeListener(id);
  }, [anim]);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    anim.stopAnimation();
    Animated.timing(anim, { toValue: target, duration, easing, useNativeDriver: false }).start();
  }, [target, anim, duration, easing]);
  return val;
}

const FloatingViewCartBarImpl = forwardRef<FloatingViewCartBarState, FloatingViewCartBarProps>(
  function FloatingViewCartBar({ onTap, bottomOffset = 24.0 }, ref) {
    const palette = usePalette();
    const cartState = useWatch(cartViewModelProvider);
    const effectiveBottomOffset = bottomOffset;

    const bumpController = useRef(new Animated.Value(0)).current;
    const [barWidth, setBarWidth] = useState(0);

    // Stable, always-laid-out anchor marking where the bar sits when shown.
    // Add-to-cart flight animations target this (not the animated pill, whose
    // frame is off-screen while the bar is hidden), so the product always
    // lands on the View Cart button even on the very first add.
    const flightAnchorKey = useRef<View>(null);

    const bump = () => {
      bumpController.stopAnimation();
      bumpController.setValue(0);
      Animated.timing(bumpController, {
        toValue: 1,
        duration: 600,
        easing: Easing.linear,
        useNativeDriver: true,
      }).start();
    };

    useImperativeHandle(ref, () => ({ bump, flightAnchorKey }), []);

    // Animate the bar on every cart update (new item OR quantity increase),
    // signalling that the cart changed. The bar is not auto-hidden — it stays
    // up as long as the cart has items and only slides away when it empties.
    useListen(cartViewModelProvider, (previous, next) => {
      const prevQty = previous?.totalQuantity ?? 0;
      if (next.totalQuantity > prevQty) {
        bump();
      }
    });

    const shouldShow = cartState.items.length > 0;

    // AnimatedPositioned(bottom) + AnimatedScale, both 500ms elasticOut.
    const slide = useRef(new Animated.Value(shouldShow ? 0 : 144.0)).current;
    const show = useRef(new Animated.Value(shouldShow ? 1 : 0)).current;
    const firstRender = useRef(true);
    useEffect(() => {
      if (firstRender.current) {
        firstRender.current = false;
        return;
      }
      Animated.parallel([
        Animated.timing(slide, {
          toValue: shouldShow ? 0 : 144.0,
          duration: 500,
          easing: elasticOut,
          useNativeDriver: true,
        }),
        Animated.timing(show, {
          toValue: shouldShow ? 1.0 : 0.0, // Grows from 0%
          duration: 500,
          easing: elasticOut,
          useNativeDriver: true,
        }),
      ]).start();
    }, [shouldShow, slide, show]);

    const subtotalVal = useTweenNumber(cartState.subtotal, 400, cEaseOut);
    // Total units, not distinct lines: adding seven of one burger read
    // "1 item" next to ₹350, which looked like the quantity had been dropped.
    const qtyVal = useTweenNumber(cartState.totalQuantity, 300, cEaseOutBack);

    const scale = bumpController.interpolate(scaleTable);
    const amountScale = bumpController.interpolate(amountTable);
    const glow = bumpController.interpolate(glowTable);
    const glowX = Animated.add(Animated.multiply(glow, barWidth), -40);

    // Small overlapping stack of the added-item thumbnails, shown on the
    // right end of the bar. Displays up to 3 thumbnails with a "+N" badge for
    // any remaining distinct items.
    const buildItemStack = (items: CartItemModel[]) => {
      const thumbSize = 34;
      const step = 24; // horizontal shift per icon (10px overlap)

      const visible = items.slice(0, 3);
      const extra = items.length - visible.length;
      const slots = visible.length + (extra > 0 ? 1 : 0);
      const width = thumbSize + (slots - 1) * step;

      return (
        <View style={{ width, height: thumbSize }}>
          {visible.map((it, i) => (
            <View key={it.id} style={{ position: 'absolute', left: i * step, top: 0 }}>
              {squareThumb(it.food.imageUrl)}
            </View>
          ))}
          {extra > 0 && (
            <View style={{ position: 'absolute', left: visible.length * step, top: 0 }}>{extraBadge(extra)}</View>
          )}
        </View>
      );
    };

    const squareThumb = (url: string) => (
      <View
        style={{
          width: 34,
          height: 34,
          padding: 2,
          backgroundColor: palette.bg(Colors.white),
          borderRadius: 10,
          shadowColor: '#000',
          shadowOpacity: 0.15,
          shadowRadius: 2,
          shadowOffset: { width: 0, height: 1 },
          elevation: 2,
        }}
      >
        <View style={{ flex: 1, borderRadius: 8, overflow: 'hidden' }}>
          <SmartImage url={url} category={ImageCategory.food} width={30} height={30} />
        </View>
      </View>
    );

    const extraBadge = (extra: number) => (
      <View
        style={{
          width: 34,
          height: 34,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: withAlpha(palette.bg(Colors.white), 0.25),
          borderRadius: 10,
          borderWidth: 1.5,
          borderColor: palette.line(Colors.white),
        }}
      >
        <Text style={{ color: Colors.white, fontSize: 11, fontWeight: '700' }}>{`+${extra}`}</Text>
      </View>
    );

    const qty = Math.round(qtyVal);

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        {/* Stable invisible flight anchor at the bar's shown position. */}
        <View
          ref={flightAnchorKey}
          collapsable={false}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 20,
            right: 20,
            bottom: effectiveBottomOffset,
            height: FloatingViewCartBarHeight,
          }}
        />

        <Animated.View
          pointerEvents={shouldShow ? 'box-none' : 'none'}
          style={{
            position: 'absolute',
            bottom: effectiveBottomOffset,
            left: 20,
            right: 20,
            transform: [{ translateY: slide }, { scale: show }, { scale }],
          }}
        >
          <Pressable onPress={onTap}>
            <View
              onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 8,
                backgroundColor: AppColors.primary,
                borderRadius: 24,
                shadowColor: AppColors.primary,
                shadowOpacity: 0.4,
                shadowRadius: 10,
                shadowOffset: { width: 0, height: 8 },
                elevation: 10,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {/* Total amount (left) — smooth count-up + a subtle
                    1.0 -> 1.08 -> 1.0 pulse every time it changes. */}
                <View style={{ flex: 1 }}>
                  <Animated.View style={{ transformOrigin: 'left center', transform: [{ scale: amountScale }] }}>
                    <Text style={{ color: Colors.white, fontSize: 17, fontWeight: '700' }}>
                      {`₹${Math.trunc(subtotalVal)}`}
                    </Text>
                    <Text style={{ color: Colors.white, fontSize: 12, fontWeight: '500' }}>
                      {`${qty} item${qty !== 1 ? 's' : ''}`}
                    </Text>
                  </Animated.View>
                </View>

                {/* Overlapping stack of added-item thumbnails (right end) */}
                {cartState.items.length > 0 && (
                  <>
                    {buildItemStack(cartState.items)}
                    <View style={{ width: 12 }} />
                  </>
                )}

                {/* View Cart label + chevron (right) */}
                <Text style={{ color: Colors.white, fontSize: 15, fontWeight: '700' }}>View Cart</Text>
                <Icon name="chevron_right" color={Colors.white} size={24} />
              </View>

              {/* Glow sweep (foreground painter), clipped to the pill. */}
              <View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { borderRadius: 24, overflow: 'hidden' }]}
              >
                <Animated.View
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: 0,
                    width: 80,
                    transform: [{ translateX: glowX }],
                  }}
                >
                  {/* RN: BlendMode.screen is not available; drawn as a plain white highlight. */}
                  <LinearGradient
                    colors={[withAlpha(Colors.white, 0.0), withAlpha(Colors.white, 0.6), withAlpha(Colors.white, 0.0)]}
                    locations={[0.0, 0.5, 1.0]}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={StyleSheet.absoluteFill}
                  />
                </Animated.View>
              </View>
            </View>
          </Pressable>
        </Animated.View>
      </View>
    );
  },
);

/// The pill's laid-out height. Published so screens that float something
/// above it can derive their own offset instead of hardcoding a guess that
/// silently goes wrong when the bar grows.
const FloatingViewCartBarHeight = 56;

export const FloatingViewCartBar = Object.assign(FloatingViewCartBarImpl, {
  barHeight: FloatingViewCartBarHeight,
});
