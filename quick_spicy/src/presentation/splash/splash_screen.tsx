/**
 * Port of splash_screen.dart — the brand splash: a white amoeba blob that
 * pops in and spreads over the screen, the logo scaling up then beating like a
 * heart, the "superfast delivery" tagline and a three-dot loader.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
import { heroBannersProvider } from '../home/viewmodels/banners_viewmodel';
import { zoneViewModelProvider } from '../home/viewmodels/zone_viewmodel';
import { UpdateService } from '../../core/services/update_service';
import { RouteNames } from '../navigation/route_names';
import { AppColors, Colors, usePalette } from '../branding/app_colors';
import { authViewModelProvider } from '../auth/viewmodels/auth_viewmodel';
import { useProviderRef, useWatch } from '../../core/state/riverpod';
import { seasonalThemeProvider } from '../branding/seasonal_theme_provider';
import { ChristmasSplash } from '../home/widgets/christmas_fx';
import { NewYearSplash } from '../home/widgets/new_year_fx';
import { router } from '../../ui/router';
import { Text } from '../../ui/Text';

// Flutter curve constants (exact cubic beziers).
const easeOutBack = Easing.bezierFn(0.175, 0.885, 0.32, 1.275);
const easeInOutCubic = Easing.bezierFn(0.645, 0.045, 0.355, 1.0);
const easeIn = Easing.bezierFn(0.42, 0.0, 1.0, 1.0);
const easeInOut = Easing.bezierFn(0.42, 0.0, 0.58, 1.0);
const easeOutCubic = Easing.bezierFn(0.215, 0.61, 0.355, 1.0);
const easeInCubic = Easing.bezierFn(0.55, 0.055, 0.675, 0.19);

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

/** Realistic double-thump heartbeat (TweenSequence weights 20/15/25/40). */
function heartbeat(t: number): number {
  'worklet';
  if (t < 0.2) return tween(easeOutCubic(t / 0.2), 1.0, 1.1);
  if (t < 0.35) return tween(easeInCubic((t - 0.2) / 0.15), 1.1, 1.02);
  if (t < 0.6) return tween(easeOutCubic((t - 0.35) / 0.25), 1.02, 1.14);
  return tween(easeInCubic(Math.min(1, (t - 0.6) / 0.4)), 1.14, 1.0);
}

/** The theme and day the festive splash last played, e.g. "newyear:Wed Dec 30 2026". */
const FESTIVE_SPLASH_KEY = 'festive_splash_seen_v1';

export function SplashScreen() {
  const ref = useProviderRef();
  const mountedRef = useRef(true);
  const [logoFailed, setLogoFailed] = useState(false);
  // The admin's Christmas or New Year theme: the splash is its animation, and
  // the app moves on when it ends (or is tapped) instead of after the logo.
  // Only on the first open of the day: five seconds on every open made the
  // app feel slow. Other opens get the normal splash.
  const seasonal = useWatch(seasonalThemeProvider);
  const festiveDay = `${seasonal}:${new Date().toDateString()}`;
  const [festiveSeen, setFestiveSeen] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    AsyncStorage.getItem(FESTIVE_SPLASH_KEY)
      .then((v) => setFestiveSeen(v))
      .catch(() => setFestiveSeen(null));
  }, []);
  const festive = seasonal !== 'default' && festiveSeen !== undefined && festiveSeen !== festiveDay;
  useEffect(() => {
    if (festive) void AsyncStorage.setItem(FESTIVE_SPLASH_KEY, festiveDay).catch(() => undefined);
  }, [festive, festiveDay]);
  const festiveRef = useRef(festive);
  festiveRef.current = festive;

  const progress = useSharedValue(0); // _animationController
  const beat = useSharedValue(0); // _heartbeatController
  const beating = useSharedValue(false); // _heartbeatController.isAnimating

  /** Signed-out customers land on login, not Home. */
  const goNext = async () => {
    if (!mountedRef.current) return;
    // Awaited rather than read: the session restore is still in flight on a
    // cold start, and reading it now would report "signed out" for a customer
    // who has a perfectly good saved session.
    const user = await ref.read(authViewModelProvider.future).catch(() => null);
    if (!mountedRef.current) return;
    router.go(user == null ? RouteNames.login : RouteNames.home);
  };

  const introDone = useRef(false);
  // The theme came back as default after the video took over: go on now.
  useEffect(() => {
    if (!festive && introDone.current) void goNext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [festive]);

  const onIntroDone = () => {
    introDone.current = true;
    if (mountedRef.current) {
      beating.value = true;
      beat.value = 0;
      beat.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1, false);
    }
    if (!festiveRef.current) setTimeout(() => void goNext(), 150);
  };

  useEffect(() => {
    mountedRef.current = true;
    void UpdateService.checkForUpdate();
    progress.value = withTiming(1, { duration: 1100, easing: Easing.linear }, (finished) => {
      if (finished) runOnJS(onIntroDone)();
    });
    warmUpHome();
    return () => {
      mountedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Starts the home screen's slow work while the splash plays: the location
   * and zone lookup, and the hero banners, whose images are fetched into the
   * cache so the header appears with them rather than filling in afterwards.
   */
  const warmUpHome = () => {
    ref.read(zoneViewModelProvider);
    ref
      .read(heroBannersProvider.future)
      .then((urls: string[]) => {
        const toFetch = urls.slice(0, 3).filter((u) => u.startsWith('http'));
        // RN: expo-image prefetch keys on the full URL (no custom cacheKey).
        if (toFetch.length > 0) void Image.prefetch(toFetch, 'disk').catch(() => {});
      })
      .catch(() => {});
  };

  const blobStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const blobScale = tween(interval(t, 0.0, 0.38, easeOutBack), 0, 1);
    const screenSpread = tween(interval(t, 0.45, 0.85, easeInOutCubic), 1, 16);
    return { transform: [{ scale: blobScale * screenSpread }] };
  });

  const logoLayerStyle = useAnimatedStyle(() => ({
    opacity: tween(interval(progress.value, 0.08, 0.38, easeIn), 0, 1),
  }));

  const logoScaleStyle = useAnimatedStyle(() => {
    const logoScale = tween(interval(progress.value, 0.08, 0.52, easeOutBack), 0.2, 1);
    const mult = beating.value ? heartbeat(beat.value) : 1.0;
    return { transform: [{ scale: logoScale * mult }] };
  });

  const loaderStyle = useAnimatedStyle(() => ({
    opacity: tween(interval(progress.value, 0.7, 1.0, easeIn), 0, 1),
  }));

  return (
    <View style={[styles.root, { backgroundColor: AppColors.primary }]}>
      {/* Hide status bar during splash screen (keeps bottom nav bar if present) */}
      <StatusBar hidden />

      {/* 1. Premium Hand-crafted Amoeba Shape */}
      <View style={styles.center} pointerEvents="none">
        <Animated.View style={[{ width: 480, height: 480 }, blobStyle]}>
          <Svg width={480} height={480}>
            <Path d={amoebaPath(480, 480)} fill={AppColors.primaryDeep} />
          </Svg>
        </Animated.View>
      </View>

      {/* 2. Logo Component with Scale-Up & Heartbeat Pulse */}
      <Animated.View style={[styles.center, logoLayerStyle]} pointerEvents="none">
        <View style={{ alignItems: 'center' }}>
          <Animated.View style={[{ width: 250, height: 250, alignItems: 'center', justifyContent: 'center' }, logoScaleStyle]}>
            {logoFailed ? (
              <Text style={{ fontSize: 36, fontWeight: '700', color: Colors.white }}>Quick Spicy</Text>
            ) : (
              <Image
                source={require('../../../assets/images/splash.webp')}
                style={{ width: 250, height: 250 }}
                contentFit="contain"
                onError={() => setLogoFailed(true)}
              />
            )}
          </Animated.View>
        </View>
      </Animated.View>

      {/* 3. Bottom Loader Dots Matrix */}
      <Animated.View style={[{ position: 'absolute', bottom: 65, left: 0, right: 0, alignItems: 'center' }, loaderStyle]}>
        <VideoStyleDotLoader />
      </Animated.View>

      {/* Over everything, the loader included. */}
      {festive && seasonal === 'christmas' && <ChristmasSplash onDone={() => void goNext()} />}
      {festive && seasonal === 'newyear' && <NewYearSplash onDone={() => void goNext()} />}
    </View>
  );
}

/**
 * Port of PerfectAmoebaClipper — precise control vectors mapping a fluid,
 * smooth amoebic structure. Returns an SVG path for a [w] x [h] box.
 */
export function amoebaPath(w: number, h: number): string {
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

export function VideoStyleDotLoader() {
  const palette = usePalette();
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1, false);
  }, [t]);
  const white = palette.bg(Colors.white);
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} index={i} t={t} color={white} />
      ))}
    </View>
  );
}

function Dot({ index, t, color }: { index: number; t: SharedValue<number>; color: string }) {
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
      style={[{ marginHorizontal: 5, width: 5.5, height: 5.5, borderRadius: 2.75, backgroundColor: color }, style]}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
});
