/** Port of location_access_prompt.dart. */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { homeViewModelProvider } from '../viewmodels/home_viewmodel';
import { UserLocation, exploringHereProvider, userLocationProvider } from '../viewmodels/user_location_provider';
import { addressViewModelProvider } from '../../address/viewmodels/address_viewmodel';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { zoneViewModelProvider } from '../viewmodels/zone_viewmodel';
import { invalidate, read, useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { RouteNames } from '../../navigation/route_names';
import { h, r, sp, w } from '../../../ui/screen_util';

// ---------------------------------------------------------------------------
// Geolocator equivalents on expo-location
// ---------------------------------------------------------------------------

type LocationPermission = 'denied' | 'deniedForever' | 'whileInUse' | 'always';

async function isLocationServiceEnabled(): Promise<boolean> {
  return Location.hasServicesEnabledAsync();
}

async function checkPermission(): Promise<LocationPermission> {
  const p = await Location.getForegroundPermissionsAsync();
  if (p.granted) return 'whileInUse';
  return p.canAskAgain ? 'denied' : 'deniedForever';
}

async function requestPermission(): Promise<LocationPermission> {
  const p = await Location.requestForegroundPermissionsAsync();
  if (p.granted) return 'whileInUse';
  return p.canAskAgain ? 'denied' : 'deniedForever';
}

async function openLocationSettings(): Promise<void> {
  if (Platform.OS === 'android') {
    // RN's sendIntent never resolves once Settings opens (it only rejects on failure), so cap the wait.
    await Promise.race([Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS'), new Promise<void>((r) => setTimeout(r, 1000))]);
  } else {
    await Linking.openSettings();
  }
}

async function openAppSettings(): Promise<void> {
  await Linking.openSettings();
}

const isGranted = (p: LocationPermission) => p === 'whileInUse' || p === 'always';

/**
 * What a "Grant / Enable location" tap does:
 *  1. Location turned off → Google's in-app "Turn on location" dialog (Android),
 *     falling back to the Location settings page.
 *  2. Permission missing → always ask Android first. expo's `canAskAgain` also reads
 *     false after a dismissed dialog, so trusting it sent people to App info for
 *     nothing. App info opens only when Android answers instantly without showing a
 *     dialog — the real "don't ask again" case, where Settings is the only way.
 */
export async function requestLocationAccess(): Promise<void> {
  if (!(await isLocationServiceEnabled())) {
    if (Platform.OS === 'android') {
      try {
        await Location.enableNetworkProviderAsync();
      } catch {
        // Dismissed or unavailable: let them flip it in Settings instead.
        await openLocationSettings();
        return;
      }
    } else {
      await openLocationSettings();
      return;
    }
    if (!(await isLocationServiceEnabled())) return;
  }
  if (isGranted(await checkPermission())) return;
  const askedAt = Date.now();
  const permission = await capped(requestPermission());
  // ponytail: 500ms "no dialog was shown" heuristic; Android exposes no direct signal for it.
  if (!isGranted(permission) && Date.now() - askedAt < 500) await openAppSettings();
}

/**
 * Asked once, right after the splash: turn location on (Google's in-app dialog),
 * then the location permission. Never sends anyone to Settings — that only
 * happens from a tap on the strip or the location screen.
 */
export async function askStartupLocation(): Promise<void> {
  UserLocation.mayAsk = true;
  try {
    if (!(await isLocationServiceEnabled())) {
      if (Platform.OS !== 'android') return;
      await Location.enableNetworkProviderAsync().catch(() => {});
      if (!(await isLocationServiceEnabled())) return;
    }
    let permission = await checkPermission();
    // Not just 'denied': expo's canAskAgain can wrongly read false, and Android silently refuses a real "don't ask again".
    if (!isGranted(permission)) permission = await capped(requestPermission());
    if (isGranted(permission)) {
      invalidate(userLocationProvider);
      invalidate(zoneViewModelProvider);
      await startAtCurrentLocation();
    }
  } catch {
    // A failed ask leaves the strip / location screen to offer it again.
  }
}

/**
 * Opening the app with location on browses around the phone (QA #230), unless
 * the phone is at the saved default address, which then stays selected. The
 * customer can still switch to any saved address from the header.
 */
async function startAtCurrentLocation(): Promise<void> {
  const choice = read(exploringHereProvider.notifier);
  const changes = choice.changes;
  const here = await UserLocation.current({ forceRefresh: true });
  if (here == null) return;
  const addresses = read(addressViewModelProvider.notifier);
  if (read(authViewModelProvider).value != null && read(addressViewModelProvider).length === 0) await addresses.load();
  const saved = addresses.defaultAddress;
  const atSaved =
    saved?.latitude != null &&
    saved.longitude != null &&
    _metersBetween(here.latitude, here.longitude, saved.latitude, saved.longitude) <= 300;
  // Picked a place while this was looking: theirs stands.
  if (choice.changes !== changes) return;
  choice.set(!atSaved);
}

/** Equirectangular distance: plenty for "is the phone at this address" (a few hundred metres). */
function _metersBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const x = (lng2 - lng1) * rad * Math.cos(((lat1 + lat2) / 2) * rad);
  const y = (lat2 - lat1) * rad;
  return Math.sqrt(x * x + y * y) * 6371000;
}

/** A permission request made while the app is in the background never answers; never let one hold the screen. */
function capped<T>(p: Promise<T>, ms = 15000): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

/** Disabled ElevatedButton colors (Material 3: onSurface 12% / 38%). */
function useDisabledColors() {
  const theme = useAppTheme();
  return {
    bg: withAlpha(theme.colorScheme.onSurface, 0.12),
    fg: withAlpha(theme.colorScheme.onSurface, 0.38),
  };
}

// ---------------------------------------------------------------------------
// LocationRequiredView
// ---------------------------------------------------------------------------

/**
 * Full-screen Location Guard rendered when location service is disabled or
 * permission missing. Users cannot access or see any app content until
 * location is enabled.
 */
export function LocationRequiredView() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const disabled = useDisabledColors();
  const [isChecking, setIsChecking] = useState(false);
  const checkingRef = useRef(false);
  const mountedRef = useRef(true);
  // The spinner follows the real GPS lookup, not just the button press.
  const loc = useWatch(userLocationProvider);
  const finding = loc.isLoading;
  const busy = isChecking || finding;
  const findingRef = useRef(finding);
  findingRef.current = finding;
  // Location is on and allowed but no fix came back: offer a way out.
  const [noFix, setNoFix] = useState(false);
  useEffect(() => {
    if (!loc.hasValue || loc.isLoading || loc.value != null) return setNoFix(false);
    void (async () => {
      const ok = (await isLocationServiceEnabled().catch(() => false)) && isGranted(await checkPermission().catch(() => 'denied' as const));
      if (mountedRef.current) setNoFix(ok);
    })();
  }, [loc]);

  const setChecking = (v: boolean) => {
    checkingRef.current = v;
    if (mountedRef.current) setIsChecking(v);
  };

  const refreshLocationState = async () => {
    if (!mountedRef.current || checkingRef.current) return;
    setChecking(true);
    try {
      const serviceEnabled = await isLocationServiceEnabled();
      if (serviceEnabled) {
        let permission = await checkPermission();
        // Back from Settings with the toggle on: ask straight away instead of making them tap again.
        // Only in the foreground: the 2s poll also lands here while Settings is still open.
        if (permission === 'denied' && AppState.currentState === 'active') permission = await capped(requestPermission());
        // Every return to the foreground (including the permission dialog
        // closing) landed here and restarted a lookup already under way, so
        // the spinner never settled (QA #5).
        if (isGranted(permission) && !findingRef.current) {
          ref.invalidate(userLocationProvider);
          ref.invalidate(zoneViewModelProvider);
          void ref.read(homeViewModelProvider.notifier).loadHomeData({ isRefresh: true });
        }
      }
    } catch {
      // ignore
    } finally {
      if (mountedRef.current) setChecking(false);
      else checkingRef.current = false;
    }
  };

  const refreshRef = useRef(refreshLocationState);
  refreshRef.current = refreshLocationState;

  useEffect(() => {
    mountedRef.current = true;
    // Auto-refresh when coming back to app from settings
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refreshRef.current();
    });
    // Auto-refresh when location toggle switches on at system level.
    // RN: expo-location has no service-status stream, so the toggle is polled.
    let lastEnabled: boolean | null = null;
    const poll = setInterval(() => {
      void isLocationServiceEnabled()
        .then((enabled) => {
          if (lastEnabled === false && enabled && AppState.currentState === 'active') void refreshRef.current();
          lastEnabled = enabled;
        })
        .catch(() => {});
    }, 2000);
    return () => {
      mountedRef.current = false;
      sub.remove();
      clearInterval(poll);
    };
  }, []);

  const handleEnableLocation = async () => {
    if (checkingRef.current) return;
    setChecking(true);
    try {
      await requestLocationAccess();
    } catch {
      // ignore
    }

    ref.invalidate(userLocationProvider);
    ref.invalidate(zoneViewModelProvider);
    void ref.read(homeViewModelProvider.notifier).loadHomeData({ isRefresh: true });

    if (mountedRef.current) setChecking(false);
    else checkingRef.current = false;
  };

  const isDark = theme.isDark;
  const bgColor = isDark ? AppColors.backgroundDark : '#FAFDFF';
  const textColor = isDark ? Colors.white : '#0F172A';

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: bgColor,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <View style={{ flex: 1, paddingHorizontal: w(24), alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ flex: 1 }} />
        <View
          style={{
            width: w(96),
            height: w(96),
            borderRadius: w(48),
            backgroundColor: withAlpha(AppColors.primary, 0.12),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="location_off_rounded" size={sp(48)} color={AppColors.primary} />
        </View>
        <View style={{ height: h(28) }} />
        <Text
          style={{
            textAlign: 'center',
            fontSize: sp(22),
            fontWeight: '900',
            color: textColor,
            letterSpacing: -0.4,
          }}
        >
          Location Required
        </Text>
        <View style={{ height: h(12) }} />
        <Text
          style={{
            textAlign: 'center',
            fontSize: sp(13.5),
            lineHeight: sp(13.5) * 1.5,
            color: isDark ? palette.fg('#94A3B8') : palette.fg('#64748B'),
            fontWeight: '500',
          }}
        >
          Quick Spicy requires your location to discover nearby restaurants, check delivery serviceability, and deliver
          your food.
        </Text>
        <View style={{ height: h(36) }} />
        <Pressable
          disabled={busy}
          onPress={() => void (noFix ? refreshLocationState() : handleEnableLocation())}
          style={{
            width: '100%',
            height: h(52),
            borderRadius: r(16),
            backgroundColor: busy ? disabled.bg : AppColors.primary,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 16,
          }}
        >
          {busy ? (
            <View style={{ width: w(20), height: w(20), alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="small" color={Colors.white} />
            </View>
          ) : (
            <Icon name="my_location_rounded" size={sp(20)} color={Colors.white} />
          )}
          <View style={{ width: 8 }} />
          <Text style={{ fontSize: sp(15), fontWeight: '700', color: busy ? disabled.fg : Colors.white }}>
            {finding ? 'Finding your location…' : isChecking ? 'Checking Location…' : noFix ? 'Try Again' : 'Enable Location'}
          </Text>
        </Pressable>
        {noFix && !busy && (
          <>
            <View style={{ height: h(12) }} />
            <Text style={{ textAlign: 'center', fontSize: sp(12.5), color: palette.fg('#64748B'), fontWeight: '500' }}>
              We couldn't find you right now. Move near a window, or enter your address.
            </Text>
          </>
        )}
        <View style={{ height: h(14) }} />
        <Pressable
          onPress={() => void router.push(RouteNames.addAddress)}
          style={{ minHeight: 40, paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center' }}
        >
          <Text style={{ fontSize: sp(13.5), fontWeight: '700', color: AppColors.primary }}>Enter address manually</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// LocationAccessPrompt
// ---------------------------------------------------------------------------

export class LocationAccessPrompt {
  private constructor() {}

  /** Refreshes the location once it is usable. Asking happens once, right after the splash (askStartupPermissions). */
  static async ensure(): Promise<void> {
    const serviceEnabled = await isLocationServiceEnabled();
    const permission = await checkPermission();

    if (serviceEnabled && isGranted(permission)) {
      invalidate(userLocationProvider);
      invalidate(zoneViewModelProvider);
    }
  }
}

// ---------------------------------------------------------------------------
// LocationPermissionBanner
// ---------------------------------------------------------------------------

/**
 * The "Location Permission is Off — GRANT" strip.
 *
 * Shown instead of blocking the app: the order is going to a saved address, so
 * the customer can browse and order without ever granting location. Renders
 * nothing once location is available.
 */
export function LocationPermissionBanner({ borderRadius = 0 }: { borderRadius?: number }) {
  const ref = useProviderRef();
  const palette = usePalette();
  // Shown only while the phone's location is switched off; a missing permission is asked for after the splash instead.
  const [serviceOff, setServiceOff] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const requestingRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    const check = () =>
      void isLocationServiceEnabled()
        .then((on) => mountedRef.current && setServiceOff(!on))
        .catch(() => {});
    check();
    // expo-location has no service-status stream, so the toggle is polled while the strip is on screen.
    const poll = setInterval(check, 2000);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && check());
    return () => {
      mountedRef.current = false;
      clearInterval(poll);
      sub.remove();
    };
  }, []);

  const grant = async () => {
    if (requestingRef.current) return;
    requestingRef.current = true;
    setIsRequesting(true);
    try {
      await requestLocationAccess();
    } catch {
      // ignore
    }

    ref.invalidate(userLocationProvider);
    ref.invalidate(zoneViewModelProvider);
    requestingRef.current = false;
    if (mountedRef.current) setIsRequesting(false);
  };

  if (!serviceOff) return null;

  return (
    <View
      style={{
        width: '100%',
        backgroundColor: AppColors.primaryDeep,
        borderRadius,
        marginBottom: borderRadius > 0 ? h(14) : 0,
        paddingLeft: w(16),
        paddingTop: h(12),
        paddingRight: w(12),
        paddingBottom: h(12),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Icon name="my_location_rounded" color={Colors.white} size={sp(20)} />
      <View style={{ width: w(10) }} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: Colors.white, fontSize: sp(14), fontWeight: '800' }}>Location is Off</Text>
        <View style={{ height: h(2) }} />
        <Text
          style={{
            color: withAlpha(Colors.white, 0.85),
            fontSize: sp(11.5),
            lineHeight: sp(11.5) * 1.3,
            fontWeight: '500',
          }}
        >
          Turn on location for an accurate address and hassle-free delivery
        </Text>
      </View>
      <View style={{ width: w(10) }} />
      <Pressable
        disabled={isRequesting}
        onPress={() => void grant()}
        style={{
          backgroundColor: palette.bg(Colors.white),
          borderRadius: r(6),
          paddingHorizontal: w(16),
          paddingVertical: h(8),
          minHeight: h(36),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {isRequesting ? (
          <View style={{ width: w(14), height: w(14), alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="small" color={AppColors.primary} style={{ transform: [{ scale: 0.7 }] }} />
          </View>
        ) : (
          <Text style={{ color: AppColors.primaryDeep, fontSize: sp(13), fontWeight: '900', letterSpacing: 0.4 }}>
            TURN ON
          </Text>
        )}
      </Pressable>
    </View>
  );
}
