import { fcmServiceProvider, flushPendingNotificationTarget } from '../../../../core/services/fcm_service';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { AppColors } from '../../../../config/theme/app_colors';
import { tokenStorageProvider } from '../../../../core/providers/core_providers';
import { UpdateService } from '../../../../core/services/update_service';
import { useProviderRef } from '../../../../core/state/riverpod';
import { AppColors as BrandColors, Colors } from '../../../../presentation/branding/app_colors';
import { router } from '../../../../ui/router';
import { Text } from '../../../../ui/Text';
import { authControllerProvider } from '../../../auth/presentation/controllers/auth_controller';
import {
  AuthAuthenticated,
  AuthPendingApproval,
  AuthRejected,
} from '../../../auth/presentation/controllers/auth_state';

// Flutter curve constants (exact cubic beziers).
const easeOutBack = Easing.bezierFn(0.175, 0.885, 0.32, 1.275);
const easeInOutCubic = Easing.bezierFn(0.645, 0.045, 0.355, 1.0);
const easeIn = Easing.bezierFn(0.42, 0.0, 1.0, 1.0);
const easeInOut = Easing.bezierFn(0.42, 0.0, 0.58, 1.0);

/** Flutter `Interval(begin, end, curve)` applied to controller value [t]. */
function interval(t: number, begin: number, end: number, curve: (x: number) => number): number {
  'worklet';
  const x = Math.min(1, Math.max(0, (t - begin) / (end - begin)));
  if (x === 0 || x === 1) return x;
  return curve(x);
}

function tween(t: number, from: number, to: number): number {
  'worklet';
  return from + (to - from) * t;
}

export function SplashScreen() {
  const ref = useProviderRef();
  const mountedRef = useRef(true);
  const [logoFailed, setLogoFailed] = useState(false);

  const progress = useSharedValue(0); // _animationController

  const resolveDestination = async () => {
    await ref.read(authControllerProvider.notifier).checkSession();
    if (!mountedRef.current) return;

    const state = ref.read(authControllerProvider);
    if (state instanceof AuthAuthenticated) {
      router.go('/orders');
      // A notification tapped to launch the app opens on top of Orders.
      flushPendingNotificationTarget(ref);
    } else if (state instanceof AuthPendingApproval) {
      router.go('/application-status', { status: 'pending', message: state.message });
    } else if (state instanceof AuthRejected) {
      router.go('/application-status', { status: 'rejected', message: state.message });
    } else {
      const hasSeenOnboarding = await ref.read(tokenStorageProvider).hasSeenOnboarding;
      if (!mountedRef.current) return;
      router.go(hasSeenOnboarding ? '/login' : '/onboarding');
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    void UpdateService.checkForUpdate();
    progress.value = withTiming(1, { duration: 2400, easing: Easing.linear }, (finished) => {
      if (finished) runOnJS(onAnimationDone)();
    });
    return () => {
      mountedRef.current = false;
      // Every permission dialog comes once the splash is gone, never over it.
      void ref.read(fcmServiceProvider).askNotificationPermission();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onAnimationDone() {
    void resolveDestination();
  }

  const blobStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const blobScale = tween(interval(t, 0.0, 0.38, easeOutBack), 0, 1);
    const screenSpread = tween(interval(t, 0.45, 0.85, easeInOutCubic), 1, 16);
    return { transform: [{ scale: blobScale * screenSpread }] };
  });

  const logoStyle = useAnimatedStyle(() => ({
    opacity: tween(interval(progress.value, 0.15, 0.48, easeIn), 0, 1),
  }));

  const loaderStyle = useAnimatedStyle(() => ({
    opacity: tween(interval(progress.value, 0.75, 1.0, easeIn), 0, 1),
  }));

  return (
    <View style={[styles.root, { backgroundColor: AppColors.primary }]}>
      {/* Hide status bar during splash screen (keeps bottom nav bar if present) */}
      <StatusBar hidden />

      {/* 1. Premium Hand-crafted Amoeba Shape */}
      <View style={styles.center} pointerEvents="none">
        <Animated.View style={[{ width: 480, height: 480 }, blobStyle]}>
          <Svg width={480} height={480}>
            <Path d={perfectAmoebaPath(480, 480)} fill={BrandColors.primaryDeep} />
          </Svg>
        </Animated.View>
      </View>

      {/* 2. Logo Component */}
      <Animated.View style={[styles.center, logoStyle]} pointerEvents="none">
        {logoFailed ? (
          <Text style={{ fontSize: 36, fontWeight: '700', color: Colors.white }}>QuickSpicy</Text>
        ) : (
          <Image
            source={require('../../../../../assets/images/splash.webp')}
            style={{ width: 270, height: 270 }}
            contentFit="contain"
            onError={() => setLogoFailed(true)}
          />
        )}
      </Animated.View>

      {/* 3. Bottom Loader Dots Matrix */}
      <Animated.View style={[{ position: 'absolute', bottom: 65, left: 0, right: 0, alignItems: 'center' }, loaderStyle]}>
        <VideoStyleDotLoader />
      </Animated.View>
    </View>
  );
}

/**
 * Port of PerfectAmoebaClipper — precise control vectors mapping a fluid,
 * smooth amoebic structure. Returns an SVG path for a [w] x [h] box.
 */
export function perfectAmoebaPath(w: number, h: number): string {
  const p = (x: number, y: number) => `${w * x} ${h * y}`;
  return [
    // Start at a smooth dip on the top side
    `M ${p(0.5, 0.25)}`,
    // Top-right smooth protrusion
    `C ${p(0.6, 0.15)} ${p(0.75, 0.1)} ${p(0.82, 0.25)}`,
    `C ${p(0.88, 0.38)} ${p(0.72, 0.48)} ${p(0.85, 0.55)}`,
    // Mid-right fluid extension
    `C ${p(0.98, 0.62)} ${p(0.95, 0.78)} ${p(0.78, 0.82)}`,
    // Bottom asymmetric elongated pseudopodia lobe
    `C ${p(0.65, 0.85)} ${p(0.55, 0.98)} ${p(0.42, 0.9)}`,
    `C ${p(0.32, 0.82)} ${p(0.35, 0.7)} ${p(0.22, 0.72)}`,
    // Bottom-left wide organic curve
    `C ${p(0.08, 0.75)} ${p(0.02, 0.55)} ${p(0.15, 0.45)}`,
    // Upper-left smooth arm wrapping back around the logo area
    `C ${p(0.25, 0.38)} ${p(0.12, 0.2)} ${p(0.32, 0.22)}`,
    `C ${p(0.42, 0.24)} ${p(0.45, 0.3)} ${p(0.5, 0.25)}`,
    'Z',
  ].join(' ');
}

/** Dart `PerfectAmoebaClipper` (a CustomClipper) → its SVG path builder. */
export const PerfectAmoebaClipper = { getClip: perfectAmoebaPath };

export function VideoStyleDotLoader() {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1, false);
  }, [t]);
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} index={i} t={t} />
      ))}
    </View>
  );
}

function Dot({ index, t }: { index: number; t: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const delay = index * 0.2;
    let progress = t.value - delay;
    if (progress < 0) progress += 1.0;
    const x = progress <= 0.5 ? progress * 2 : (1.0 - progress) * 2;
    const scaleOpacity = x <= 0 ? 0 : x >= 1 ? 1 : easeInOut(x);
    return { opacity: 0.25 + scaleOpacity * 0.75 };
  });
  return (
    <Animated.View
      style={[{ marginHorizontal: 5, width: 5.5, height: 5.5, borderRadius: 2.75, backgroundColor: Colors.white }, style]}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
});
