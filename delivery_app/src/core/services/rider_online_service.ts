import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import * as Location from 'expo-location';

/**
 * Starts and stops the Android foreground service that keeps the app's process
 * alive while the rider is online.
 *
 * Android freezes a backgrounded process, which is why location went stale.
 * A foreground service is the only supported way to opt out of that, and the
 * permanent "You're online" notification is the price Android charges for the
 * guarantee.
 *
 * Deliberately never throws. Going online is the rider's livelihood and must not
 * fail because an OEM refused to start a service — losing the keep-alive is a
 * degradation, not a blocker.
 *
 * RN: the MethodChannel 'app.fooddelivery/rider_online' maps to the native
 * module `RiderOnline`. When it is not linked, [start] returns false and
 * LocationService runs its own foreground service instead.
 */
export class RiderOnlineService {
  /**
   * Starts the service, but only when location permission is actually held.
   *
   * The permission is re-checked here rather than trusted from the caller. A
   * service typed `location` throws on start without it, and that throw happens
   * inside the service on the main thread where no JS try/catch can reach it.
   *
   * Returns false when it was skipped or refused; never throws.
   */
  static async start(): Promise<boolean> {
    if (Platform.OS !== 'android') return false;

    try {
      const permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted) return false;
    } catch {
      return false;
    }

    try {
      const fn = (requireOptionalNativeModule('RiderOnline') as any)?.start;
      if (typeof fn !== 'function') return false;
      return ((await fn()) as boolean | null) ?? false;
    } catch {
      return false;
    }
  }

  static async stop(): Promise<void> {
    if (Platform.OS !== 'android') return;
    try {
      const fn = (requireOptionalNativeModule('RiderOnline') as any)?.stop;
      if (typeof fn === 'function') await fn();
    } catch {
      // Nothing useful to do — the notification is at worst orphaned until the
      // process dies, and the rider is offline server-side either way.
    }
  }
}
