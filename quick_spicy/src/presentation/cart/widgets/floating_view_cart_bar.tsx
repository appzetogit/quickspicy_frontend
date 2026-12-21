import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { useListen, useWatch } from '../../../core/state/riverpod';
import { cartViewModelProvider } from '../viewmodels/cart_viewmodel';
import { CartBar } from './floating_carts_dock';

export interface FloatingViewCartBarProps {
  onTap: () => void;
  /** How far from the bottom the bar sits; screens with their own sticky bar raise it. */
  bottomOffset?: number;
}

/** What a `GlobalKey<FloatingViewCartBarState>` exposed: `bump()` and the flight anchor. */
export interface FloatingViewCartBarState {
  /** Plays the settle-bounce once. */
  bump(): void;
  /// Flight target for the add-to-cart animation on this screen.
  readonly flightAnchorKey: React.RefObject<View>;
}

/** The active cart as the same card Home shows, for every other screen. */
const FloatingViewCartBarImpl = forwardRef<FloatingViewCartBarState, FloatingViewCartBarProps>(
  function FloatingViewCartBar({ onTap, bottomOffset = 24.0 }, ref) {
    const cart = useWatch(cartViewModelProvider);
    const scale = useRef(new Animated.Value(1)).current;
    const flightAnchorKey = useRef<View>(null);

    const bump = () => {
      const to = (toValue: number) =>
        Animated.timing(scale, { toValue, duration: 180, easing: Easing.inOut(Easing.ease), useNativeDriver: true });
      scale.stopAnimation();
      Animated.sequence([to(1.05), to(0.97), to(1)]).start();
    };

    useImperativeHandle(ref, () => ({ bump, flightAnchorKey }), []);

    // Every item added, new or one more of the same, gives the bar a bounce.
    useListen(cartViewModelProvider, (previous, next) => {
      if (next.totalQuantity > (previous?.totalQuantity ?? 0)) bump();
    });

    if (cart.items.length === 0) return null;
    const active = cart.allCarts[0];

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <Animated.View
          pointerEvents="box-none"
          style={{ position: 'absolute', left: 12, right: 12, bottom: bottomOffset, transform: [{ scale }] }}
        >
          {/* Add-to-cart flights land here. */}
          <View ref={flightAnchorKey} collapsable={false}>
            <CartBar cart={active} name={cart.names[active.restaurantId] ?? 'Restaurant'} floating onViewCart={onTap} />
          </View>
        </Animated.View>
      </View>
    );
  },
);

/// The card's laid-out height. Published so screens that float something
/// above it can derive their own offset instead of hardcoding a guess that
/// silently goes wrong when the bar grows.
export const FloatingViewCartBar = Object.assign(FloatingViewCartBarImpl, { barHeight: 56 });
