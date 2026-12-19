import { locationServiceProvider } from '../../../../core/services/location_service';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Svg, { Path } from 'react-native-svg';

import { UpdateService } from '../../../../core/services/update_service';
import { useListen, useProviderRef } from '../../../../core/state/riverpod';
import { AppColors, Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { router } from '../../../../ui/router';
import { Text } from '../../../../ui/Text';

import { authControllerProvider } from '../../../auth/application/auth_controller';
import {
  AuthAuthenticated,
  AuthInitial,
  AuthLoading,
  AuthNeedsRegistration,
  AuthPendingApproval,
} from '../../../auth/application/auth_state';

/**
 * The brand colour the customer app's splash is painted in.
 *
 * Deliberately a literal, not `AppColors.primary` — this splash must match
 * the customer app's brand color exactly even if that constant changes.
 */
const _splashBrand = '#E64100';

const _logo = require('../../../../../assets/images/splash.webp');

// Flutter curves.
const easeIn = Easing.bezier(0.42, 0, 1, 1);
const easeInOut = Easing.bezier(0.42, 0, 0.58, 1);
const easeOutBack = Easing.out(Easing.back(1.70158));
const easeInOutCubic = Easing.inOut(Easing.cubic);

/** Tween(begin, end) over Interval(start, end, curve) of a 0→1 controller. */
function interval(
  controller: Animated.Value,
  start: number,
  end: number,
  curve: (t: number) => number,
  from: number,
  to: number,
) {
  return controller.interpolate({
    inputRange: [start, end],
    outputRange: [from, to],
    easing: curve,
    extrapolate: 'clamp',
  });
}

export function SplashScreen() {
  const ref = useProviderRef();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const animationController = useRef(new Animated.Value(0)).current;

  const blobScale = useRef(interval(animationController, 0.0, 0.38, easeOutBack, 0.0, 1.0)).current;
  const screenSpread = useRef(interval(animationController, 0.45, 0.85, easeInOutCubic, 1.0, 16.0)).current;
  const logoOpacity = useRef(interval(animationController, 0.15, 0.48, easeIn, 0.0, 1.0)).current;
  const loaderOpacity = useRef(interval(animationController, 0.75, 1.0, easeIn, 0.0, 1.0)).current;
  const currentScale = useRef(Animated.multiply(blobScale, screenSpread)).current;

  /**
   * Navigation waits for this. Auth often resolves well before the animation
   * does, and leaving without it cuts the splash off part-way through.
   */
  const animationDone = useRef(false);

  const tryNavigate = () => {
    if (!mountedRef.current || !animationDone.current) return;
    const authState = ref.read(authControllerProvider);
    if (authState instanceof AuthInitial || authState instanceof AuthLoading) {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(tryNavigate, 300);
      return;
    }
    if (authState instanceof AuthAuthenticated) {
      router.go('/main');
    } else if (authState instanceof AuthNeedsRegistration) {
      router.go('/register');
    } else if (authState instanceof AuthPendingApproval) {
      router.go('/account-status');
    } else {
      router.go('/phone-login');
    }
  };
  const tryNavigateRef = useRef(tryNavigate);
  tryNavigateRef.current = tryNavigate;

  useEffect(() => {
    mountedRef.current = true;
    void UpdateService.checkForUpdate();
    Animated.timing(animationController, {
      toValue: 1,
      duration: 2400,
      easing: Easing.linear,
      useNativeDriver: true,
    }).start(() => {
      // Not only on `finished`: an animation interrupted while the screen was
      // rebuilt in the background never finishes, and the app sat on the splash.
      // tryNavigate itself bails once this screen is gone.
      animationDone.current = true;
      tryNavigateRef.current();
    });
    return () => {
      mountedRef.current = false;
      if (timer.current) clearTimeout(timer.current);
      animationController.stopAnimation();
      // Every permission dialog comes once the splash is gone, whichever way it left (incl. router redirects).
      void ref.read(locationServiceProvider).promptOnStartup();
    };
  }, [animationController]);

  useListen(authControllerProvider, () => tryNavigateRef.current());

  return (
    <View style={{ flex: 1, backgroundColor: _splashBrand, alignItems: 'center', justifyContent: 'center' }}>
      {/* Hide status bar during splash screen (keeps bottom nav bar if present) */}
      <StatusBar hidden />

      {/* 1. Premium Hand-crafted Amoeba Shape */}
      <Animated.View style={{ width: 480, height: 480, transform: [{ scale: currentScale }] }}>
        <Svg width={480} height={480}>
          <Path d={new PerfectAmoebaClipper().getClip({ width: 480, height: 480 })} fill={AppColors.primaryDeep} />
        </Svg>
      </Animated.View>

      {/* 2. Logo Component */}
      <Animated.View
        style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', opacity: logoOpacity }]}
        pointerEvents="none"
      >
        <LogoImage />
      </Animated.View>

      {/* 3. Bottom Loader Dots Matrix */}
      <View style={{ position: 'absolute', bottom: 65, left: 0, right: 0, alignItems: 'center' }}>
        <Animated.View style={{ opacity: loaderOpacity }}>
          <VideoStyleDotLoader />
        </Animated.View>
      </View>
    </View>
  );
}

function LogoImage() {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <Text style={{ fontSize: 36, fontWeight: 'bold', color: Colors.white }}>QuickSpicy</Text>;
  }
  return (
    <Animated.Image
      source={_logo}
      style={{ width: 270, height: 270 }}
      resizeMode="contain"
      onError={() => setFailed(true)}
    />
  );
}

/**
 * Custom clip path utilizing precise control vectors to map a fluid, smooth
 * amoebic structure. RN: returns the SVG path drawn white by the splash.
 */
export class PerfectAmoebaClipper {
  getClip(size: { width: number; height: number }): string {
    return perfectAmoebaPath(size.width, size.height);
  }
}

function perfectAmoebaPath(width: number, height: number): string {
  const w = width;
  const h = height;
  const p = (x: number, y: number) => `${w * x} ${h * y}`;
  const c = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) =>
    `C ${p(x1, y1)} ${p(x2, y2)} ${p(x3, y3)}`;
  return [
    // Start at a smooth dip on the top side
    `M ${p(0.5, 0.25)}`,
    // Top-right smooth protrusion
    c(0.6, 0.15, 0.75, 0.1, 0.82, 0.25),
    c(0.88, 0.38, 0.72, 0.48, 0.85, 0.55),
    // Mid-right fluid extension
    c(0.98, 0.62, 0.95, 0.78, 0.78, 0.82),
    // Bottom asymmetric elongated pseudopodia lobe
    c(0.65, 0.85, 0.55, 0.98, 0.42, 0.9),
    c(0.32, 0.82, 0.35, 0.7, 0.22, 0.72),
    // Bottom-left wide organic curve
    c(0.08, 0.75, 0.02, 0.55, 0.15, 0.45),
    // Upper-left smooth arm wrapping back around the logo area
    c(0.25, 0.38, 0.12, 0.2, 0.32, 0.22),
    c(0.42, 0.24, 0.45, 0.3, 0.5, 0.25),
    'Z',
  ].join(' ');
}

export function VideoStyleDotLoader() {
  // 0→1 every 1200 ms, repeating (AnimationController..repeat()).
  const [value, setValue] = useState(0);

  useEffect(() => {
    let frame = 0;
    const start = Date.now();
    const tick = () => {
      setValue(((Date.now() - start) % 1200) / 1200);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
      {[0, 1, 2].map((index) => {
        const delay = index * 0.2;
        let progress = value - delay;
        if (progress < 0) progress += 1.0;

        const scaleOpacity = easeInOut(progress <= 0.5 ? progress * 2 : (1.0 - progress) * 2);

        return (
          <View
            key={index}
            style={{
              marginHorizontal: 5.0,
              width: 5.5,
              height: 5.5,
              borderRadius: 2.75,
              backgroundColor: withAlpha(Colors.white, 0.25 + scaleOpacity * 0.75),
            }}
          />
        );
      })}
    </View>
  );
}
