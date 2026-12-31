import React from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import messaging from '@react-native-firebase/messaging';
import * as TaskManager from 'expo-task-manager';

import { Provider, StreamController, type Stream, type StreamSubscription } from '../state/riverpod';
import { showDialog } from '../../ui/overlay';
import { LegalPageSheet } from '../widgets/legal_page_sheet';
import { Text } from '../../ui/Text';
import { AppColors } from '../theme/app_colors';

/** geolocator's `Position`, built from an expo-location fix. */
export interface Position {
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude: number;
  heading: number;
  speed: number;
  timestamp: Date;
  /** Android only: the fix came from a fake-GPS app. */
  mocked?: boolean;
  /** Date.now() when the fix reached the app; unset for a last-known position. */
  receivedAt?: number;
}

function toPosition(l: Location.LocationObject): Position {
  return {
    latitude: l.coords.latitude,
    longitude: l.coords.longitude,
    accuracy: l.coords.accuracy ?? 0,
    altitude: l.coords.altitude ?? 0,
    heading: l.coords.heading ?? 0,
    speed: l.coords.speed ?? 0,
    timestamp: new Date(l.timestamp),
    mocked: l.mocked === true,
    receivedAt: Date.now(),
  };
}

/**
 * Background location task. Must be defined at module scope so the OS can
 * deliver fixes while the app is backgrounded; it forwards them to whichever
 * LocationService is tracking.
 */
const LOCATION_TASK = 'quickspicy-rider-location';
const _taskListeners = new Set<(pos: Position) => void>();

TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data?.locations) return;
  for (const l of data.locations) {
    const pos = toPosition(l);
    for (const listener of [..._taskListeners]) listener(pos);
  }
});

/**
 * Google Play's "prominent disclosure": what location is collected, what for,
 * and that it goes on in the background. Every location permission request on
 * Android must come straight after this, and only on Agree — closing it any
 * other way is a no. Play rejected version 1.0.2 (9) for asking without it.
 */
export async function agreeToLocation(step: 'access' | 'background'): Promise<boolean> {
  if (Platform.OS !== 'android') return true; // iOS shows its own reason text in the prompt.
  const agreed = await showDialog<boolean>({
    builder: (close) => (
      <View>
        <Text style={{ fontSize: 20, fontWeight: '700', color: AppColors.lightTextPrimary }}>
          {step === 'access' ? 'How we use your location' : 'Location in the background'}
        </Text>
        <View style={{ height: 14 }} />
        <Text style={{ fontSize: 14, lineHeight: 21, color: AppColors.lightTextPrimary }}>
          {'QuickSpicy Delivery Partner collects location data to enable nearby order alerts and live delivery ' +
            'tracking even when the app is closed or not in use.'}
        </Text>
        <View style={{ height: 10 }} />
        <Text style={{ fontSize: 14, lineHeight: 21, color: AppColors.lightTextSecondary }}>
          {'While you are online, your location is sent to QuickSpicy to offer you nearby orders. During a delivery ' +
            'it is shared with the customer so they can track the order.'}
        </Text>
        {step === 'background' && (
          <Text style={{ fontSize: 14, lineHeight: 21, color: AppColors.lightTextSecondary, marginTop: 10 }}>
            {'If you agree, choose "Allow all the time" on the next screen.'}
          </Text>
        )}
        <Pressable
          onPress={() => void LegalPageSheet.show({ pageKey: 'privacy', title: 'Privacy Policy' })}
          style={{ paddingVertical: 10, alignSelf: 'flex-start' }}
        >
          <Text style={{ fontSize: 13, color: AppColors.primary, textDecorationLine: 'underline' }}>Privacy Policy</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10, gap: 8 }}>
          <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
            <Text style={{ color: AppColors.primary, fontWeight: '600' }}>Not now</Text>
          </Pressable>
          <Pressable
            onPress={() => close(true)}
            style={{ paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10, backgroundColor: AppColors.primary }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Agree</Text>
          </Pressable>
        </View>
      </View>
    ),
  });
  return agreed === true;
}

/**
 * How the phone is asked for its position. High accuracy every few seconds
 * keeps the GPS chip on, so only a trip gets it: the customer is watching.
 * A rider waiting for an order just has to stay placed for dispatch, which
 * takes positions up to 45 minutes old.
 */
const ON_TRIP = { accuracy: Location.Accuracy.High, timeInterval: 5000 };
const WAITING = { accuracy: Location.Accuracy.Balanced, timeInterval: 60000 };

/**
 * Streams GPS positions while the partner is online. On Android this runs
 * as a foreground service with a persistent notification (via expo-location's
 * `foregroundService` option) so pings keep flowing when the app is
 * backgrounded; on iOS it relies on the `location` background mode.
 */
export class LocationService {
  private _positionSubscription: StreamSubscription | null = null;
  private _positionController = new StreamController<Position>();
  lastPosition: Position | null = null;

  get positionStream(): Stream<Position> {
    return this._positionController.stream;
  }
  get isTracking(): boolean {
    return this._positionSubscription != null;
  }

  private _onTrip = false;
  private _restartWatch: (() => void) | null = null;

  private get _rate() {
    return this._onTrip ? ON_TRIP : WAITING;
  }

  /**
   * Fast GPS for a trip, slow while waiting. True when that is a change; the
   * caller then restarts the background task ([startBackgroundTask]), which
   * Android only allows with the app in front.
   */
  setOnTrip(onTrip: boolean): boolean {
    if (onTrip === this._onTrip) return false;
    this._onTrip = onTrip;
    if (!this.isTracking) return false;
    this._restartWatch?.();
    // The position held may be a minute old and rough; the trip needs a good one now.
    // One already being fetched was asked for at the slow, rough setting.
    if (onTrip) {
      this._freshFix = null;
      void this.freshPosition();
    }
    return true;
  }

  private _startupPromptAsked = false;

  /**
   * Asks for location access once, when the app opens.
   *
   * Riders were first prompted only on tapping Online, so the very first
   * thing a new partner had to do was toggle offline and back on before the
   * app would even ask.
   *
   * Deliberately lighter than [ensurePermissions]: it never force-opens
   * system settings at launch. A permanent denial or disabled GPS is still
   * handled there, at the point it actually blocks going online.
   *
   * Background location ("Allow all the time") is asked here too, once per
   * install, after a short explanation — Android 11+ answers that request by
   * opening the settings page, which is confusing without one.
   */
  async promptOnStartup(): Promise<void> {
    if (this._startupPromptAsked) return;
    this._startupPromptAsked = true;

    // Location first, so its disclosure is the first thing a new rider sees;
    // then notifications — one dialog at a time.
    await this._promptLocation();

    if (Platform.OS === 'android') {
      const n = await Notifications.getPermissionsAsync();
      // Not gated on canAskAgain: it can wrongly read false, and Android silently refuses a real "don't ask again".
      if (!n.granted) await Notifications.requestPermissionsAsync();
    } else {
      await messaging().requestPermission({ alert: true, badge: true, sound: true }).catch(() => {});
    }
  }

  private static readonly _declinedKey = 'location_disclosure_declined';

  private async _promptLocation(): Promise<void> {
    let permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) {
      // Said no before, here or to Android: ask again only when they go online.
      if (!permission.canAskAgain) return;
      if ((await AsyncStorage.getItem(LocationService._declinedKey)) === 'true') return;
      if (!(await agreeToLocation('access'))) {
        await AsyncStorage.setItem(LocationService._declinedKey, 'true');
        return;
      }
      permission = await Location.requestForegroundPermissionsAsync();
    }
    if (Platform.OS === 'android' && permission.granted) await this._offerBackgroundLocation();
  }

  private static readonly _backgroundAskedKey = 'background_location_asked';

  private async _offerBackgroundLocation(): Promise<void> {
    if ((await Location.getBackgroundPermissionsAsync()).granted) return;
    if ((await AsyncStorage.getItem(LocationService._backgroundAskedKey)) === 'true') return;
    await AsyncStorage.setItem(LocationService._backgroundAskedKey, 'true');

    if (await agreeToLocation('background')) await Location.requestBackgroundPermissionsAsync();
  }

  async ensurePermissions(): Promise<boolean> {
    // Both checks at once: going online waits on this.
    const [serviceEnabled, initialPermission] = await Promise.all([
      Location.hasServicesEnabledAsync(),
      Location.getForegroundPermissionsAsync(),
    ]);
    if (!serviceEnabled) {
      // RN: geolocator.openLocationSettings.
      if (Platform.OS === 'android') {
        // RN's sendIntent never resolves once Settings opens (it only rejects on failure), so cap the wait.
        await Promise.race([Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS'), new Promise<void>((r) => setTimeout(r, 1000))]).catch(() => Linking.openSettings());
      } else {
        await Linking.openSettings();
      }
      return false;
    }

    let permission = initialPermission;

    // deniedForever
    if (!permission.granted && permission.status === Location.PermissionStatus.DENIED && !permission.canAskAgain) {
      await Linking.openSettings();
      return false;
    }

    if (!permission.granted) {
      if (!(await agreeToLocation('access'))) return false;
      permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted && !permission.canAskAgain) {
        await Linking.openSettings();
        return false;
      }
    }

    if (!permission.granted) {
      return false;
    }

    // Background location and notifications are offered once, at app open
    // (promptOnStartup). Asking again here made every Offline→Online toggle
    // raise a prompt; the foreground service keeps tracking alive with
    // "while in use" alone, so going online does not need them.
    return true;
  }

  private _freshFix: Promise<Position | null> | null = null;

  /**
   * Asks the phone where it is right now and shares the answer like any other
   * fix. The stream only reports after 15 m of movement, so a rider standing
   * still is known by an old position. Null when the phone can't say within
   * [timeoutMs] (GPS off, no permission, no signal). Never throws.
   */
  freshPosition(timeoutMs = 8000): Promise<Position | null> {
    if (this._freshFix != null) return this._freshFix;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fix = Location.getCurrentPositionAsync({ accuracy: this._rate.accuracy })
      .then((l) => toPosition(l))
      .catch(() => null);
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    const mine: Promise<Position | null> = Promise.race([fix, timeout]).then((pos) => {
      clearTimeout(timer);
      // Replaced by a better one when a trip started.
      if (this._freshFix !== mine) return pos;
      this._freshFix = null;
      if (pos != null) {
        this.lastPosition = pos;
        this._positionController.add(pos);
      }
      return pos;
    });
    this._freshFix = mine;
    return mine;
  }

  /** One at a time: a stop still running must not undo the start after it. */
  private _taskQueue: Promise<unknown> = Promise.resolve();

  /**
   * The background half of tracking: expo-location's foreground service, whose
   * "You're online" notification is the one the rider sees. Without it every
   * update stops when the app leaves the screen. Resolves false when Android
   * refuses (it must be started with the app in front).
   */
  startBackgroundTask(): Promise<boolean> {
    const run = this._taskQueue.then(async () => {
      try {
        if (!this.isTracking) return false;
        // Always, even when it says it is started: one restored after Android
        // killed the app has no foreground service, and starting again adds it.
        await Location.startLocationUpdatesAsync(LOCATION_TASK, {
          ...this._rate,
          // By time, not distance: a rider waiting for an order does not move,
          // and timers do not run in the background to ping for them.
          distanceInterval: 0,
          pausesUpdatesAutomatically: false,
          showsBackgroundLocationIndicator: true,
          foregroundService: {
            notificationTitle: "You're online",
            notificationBody: 'Ready to receive new orders',
            notificationColor: AppColors.primary,
          },
        });
        return true;
      } catch (e) {
        console.log(`[LocationService] background location failed: ${e}`);
        return false;
      }
    });
    this._taskQueue = run;
    return run;
  }

  /** Also clears one left over from a session the app was killed in. */
  stopBackgroundTask(): Promise<unknown> {
    this._taskQueue = this._taskQueue.then(async () => {
      try {
        // Tracking again since this was asked for: leave it running.
        if (this.isTracking) return;
        if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
          await Location.stopLocationUpdatesAsync(LOCATION_TASK);
        }
      } catch {
        // Nothing was running.
      }
    });
    return this._taskQueue;
  }

  /**
   * Starts both halves: a plain watch while the app is in front, and the
   * background task for when it is not. The caller starts the task
   * ([startBackgroundTask]), to know whether Android allowed it.
   */
  startTracking(): void {
    if (this.isTracking) return;

    const onPosition = (pos: Position) => {
      this.lastPosition = pos;
      this._positionController.add(pos);
    };

    let stopWatch = () => {};
    const startWatch = () => {
      stopWatch();
      let cancelled = false;
      let watch: Location.LocationSubscription | null = null;
      stopWatch = () => {
        cancelled = true;
        watch?.remove();
        watch = null;
      };
      void Location.watchPositionAsync({ ...this._rate, distanceInterval: 15 }, (l) => onPosition(toPosition(l)))
        .then((sub) => {
          if (cancelled) sub.remove();
          else watch = sub;
        })
        .catch((e) => console.log(`[LocationService] watchPositionAsync failed: ${e}`));
    };

    _taskListeners.add(onPosition);
    startWatch();
    this._restartWatch = startWatch;

    this._positionSubscription = {
      cancel: () => {
        _taskListeners.delete(onPosition);
        this._restartWatch = null;
        stopWatch();
      },
    };
  }

  stopTracking(): void {
    this._positionSubscription?.cancel();
    this._positionSubscription = null;
    void this.stopBackgroundTask();
  }

  dispose(): void {
    this.stopTracking();
    this._positionController.close();
  }
}

export const locationServiceProvider = Provider<LocationService>((ref) => {
  const service = new LocationService();
  ref.onDispose(() => service.dispose());
  return service;
});
