import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';

import { FutureProvider, Notifier, NotifierProvider, Provider } from '../../../core/state/riverpod';
import { addressViewModelProvider } from '../../address/viewmodels/address_viewmodel';
import { locationServiceProvider } from '../../../di/location_providers';

/** geolocator's `Position` — the fields the app reads. */
export interface Position {
  latitude: number;
  longitude: number;
  accuracy?: number;
  timestamp?: number;
}

export type LatLng = { lat: number; lng: number };

/** Dart records compare by value; JS objects do not. */
export function sameLatLng(a: LatLng | null | undefined, b: LatLng | null | undefined): boolean {
  if (a == null || b == null) return a == b;
  return a.lat === b.lat && a.lng === b.lng;
}

// Keeps the same object while the value is unchanged, so watchers are not
// notified of an "equal" record (Dart's `==` on records is by value).
let _lastPhonePoint: LatLng | null = null;
let _lastDeliveryPoint: LatLng | null = null;
function stablePhone(p: LatLng | null): LatLng | null {
  if (!sameLatLng(p, _lastPhonePoint)) _lastPhonePoint = p;
  return _lastPhonePoint;
}
function stableDelivery(p: LatLng | null): LatLng | null {
  if (!sameLatLng(p, _lastDeliveryPoint)) _lastDeliveryPoint = p;
  return _lastDeliveryPoint;
}

function metresBetween(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad);
  const y = (b.latitude - a.latitude) * rad;
  return Math.sqrt(x * x + y * y) * 6371000;
}

function toPosition(o: Location.LocationObject): Position {
  return {
    latitude: o.coords.latitude,
    longitude: o.coords.longitude,
    accuracy: o.coords.accuracy ?? undefined,
    timestamp: o.timestamp,
  };
}

function fixWithin(accuracy: Location.Accuracy, ms: number): Promise<Position> {
  return new Promise<Position>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('TimeoutException')), ms);
    Location.getCurrentPositionAsync({ accuracy })
      .then((p) => {
        clearTimeout(t);
        resolve(toPosition(p));
      })
      .catch((e) => {
        clearTimeout(t);
        reject(e);
      });
  });
}

/**
 * A fresh fix. Network (balanced) and GPS are asked at the same time and the
 * first answer wins: network is fast indoors, GPS covers a phone whose location
 * was only just switched on. Asking them one after the other made a first-run
 * lookup take up to 20s (QA #5). Then whatever last fix the OS picked up.
 */
async function getCurrentPosition(): Promise<Position> {
  const fixes = [fixWithin(Location.Accuracy.Balanced, 8000), fixWithin(Location.Accuracy.High, 12000)];
  try {
    return await new Promise<Position>((resolve, reject) => {
      let pending = fixes.length;
      for (const f of fixes) f.then(resolve, (e) => --pending === 0 && reject(e));
    });
  } catch (e) {
    const last = await Location.getLastKnownPositionAsync().catch(() => null);
    if (last != null) return toPosition(last);
    throw e;
  }
}

/**
 * The device's current position, or null when location is off or denied.
 *
 * Shared so the restaurant listing can send `lat`/`lng` alongside zone
 * detection. Without those params the backend cannot compute `distanceInKm`.
 *
 * Cached for [_ttl]: a fresh GPS fix per list request would be slow and drain
 * battery.
 */
export const userLocationProvider = FutureProvider<Position | null>(async (ref) => {
  UserLocation.onMoved = () => ref.invalidateSelf();
  return UserLocation.current({ forceRefresh: true });
});

/**
 * Plain lat/lng of the *phone*, for callers that only need the numbers.
 *
 * Discovery should use [deliveryPointProvider] instead — see the note there.
 */
export const userLatLngProvider = Provider<LatLng | null>((ref) => {
  const a = ref.watch(userLocationProvider);
  const p = a.hasValue && !a.hasError ? a.value : null;
  return stablePhone(p == null ? null : { lat: p.latitude, lng: p.longitude });
});

/**
 * Where to look for restaurants: the delivery address the customer picked,
 * falling back to the phone's own position.
 *
 * The listing used to be driven by GPS alone, so ordering to an Indore address
 * from a phone sitting in Bhiwandi still listed Bhiwandi restaurants — the food
 * is delivered to the address, so that is what discovery has to follow.
 *
 * Also mirrored onto [UserLocation.selectedAddressPoint] for the synchronous
 * call sites (the repository and the catalog datasource) that cannot read a
 * provider mid-request.
 */
export const deliveryPointProvider = Provider<LatLng | null>((ref) => {
  // "Use my current location": browse around the phone, whatever address is
  // saved. Checkout still asks for a real address before ordering.
  // The newest fix first: the provider still holds the last place for a moment
  // after a new lookup, which moved the app there and back. With no fix at all
  // the saved address is used; null here takes the whole app off the screen.
  if (ref.watch(exploringHereProvider)) {
    // The place found when the customer chose "Use my current location" stays
    // the place until they choose again: following the phone moved the app
    // (and reloaded the feed) every time the phone moved or the app reopened.
    const pinned = ref.watch(pinnedHereProvider);
    if (pinned != null) {
      UserLocation.selectedAddressPoint = pinned;
      return stableDelivery(pinned);
    }
    const watched = ref.watch(userLatLngProvider);
    const last = UserLocation.lastKnown;
    const here = last != null ? { lat: last.latitude, lng: last.longitude } : watched;
    if (here != null) {
      // Chosen before places were kept: keep the first one found from now on.
      setTimeout(() => ref.read(pinnedHereProvider.notifier).setIfEmpty(here), 0);
      UserLocation.selectedAddressPoint = null;
      return stableDelivery(here);
    }
  }
  // Watched for the rebuild, read for the selection rule — `defaultAddress`
  // already encodes which of the saved addresses is the live one.
  ref.watch(addressViewModelProvider);
  const address = ref.read(addressViewModelProvider.notifier).defaultAddress;

  const lat = address?.latitude;
  const lng = address?.longitude;
  const point = lat != null && lng != null ? { lat, lng } : null;

  UserLocation.selectedAddressPoint = point;
  return stableDelivery(point ?? ref.watch(userLatLngProvider));
});

/**
 * True while the customer browses by the phone's location ("Use my current
 * location") rather than a saved address. Picking an address ends it.
 *
 * Remembered across restarts: reopening the app used to drop back to the saved
 * default address, which can be in another city.
 */
export class ExploringHere extends Notifier<boolean> {
  private static readonly _key = 'exploring_here';

  /** How often this was set, so a slow lookup can tell the customer chose meanwhile. */
  changes = 0;

  build(): boolean {
    // Prefs load asynchronously; the first frame uses the saved address and
    // switches over as soon as the stored choice is read.
    AsyncStorage.getItem(ExploringHere._key)
      .then((v) => {
        if (this.ref.mounted && this.changes === 0 && v === 'true') this.state = true;
      })
      .catch(() => {});
    return false;
  }

  set(value: boolean) {
    this.changes++;
    this.state = value;
    void AsyncStorage.setItem(ExploringHere._key, value ? 'true' : 'false').catch(() => {});
  }
}

export const exploringHereProvider = NotifierProvider<ExploringHere, boolean>(() => new ExploringHere());

/**
 * Where the phone was when the customer last chose "Use my current location".
 * Kept across restarts; only choosing it again moves it.
 */
export class PinnedHere extends Notifier<LatLng | null> {
  private static readonly _key = 'exploring_point_v1';
  private changes = 0;

  build(): LatLng | null {
    AsyncStorage.getItem(PinnedHere._key)
      .then((v) => {
        const p = v == null ? null : (JSON.parse(v) as LatLng);
        if (this.ref.mounted && this.changes === 0 && typeof p?.lat === 'number' && typeof p?.lng === 'number') this.state = p;
      })
      .catch(() => {});
    return null;
  }

  set(point: LatLng) {
    this.changes++;
    this.state = point;
    void AsyncStorage.setItem(PinnedHere._key, JSON.stringify(point)).catch(() => {});
  }

  setIfEmpty(point: LatLng) {
    if (this.state == null) this.set(point);
  }
}

export const pinnedHereProvider = NotifierProvider<PinnedHere, LatLng | null>(() => new PinnedHere());

/**
 * The street address of the phone's position while exploring, for the Home
 * header (it used to say only "Current location"). Null until resolved.
 */
export const exploringAddressProvider = FutureProvider<string | null>(async (ref) => {
  if (!ref.watch(exploringHereProvider)) return null;
  const point = ref.watch(pinnedHereProvider) ?? ref.watch(userLatLngProvider);
  if (point == null) return null;
  const r = await ref.read(locationServiceProvider).reverseGeocode(point.lat, point.lng);
  const text = r.fullAddress.trim();
  // A failed lookup returns "Lat: …, Lng: …", which is not worth showing.
  return text.length === 0 || text.startsWith('Lat:') ? null : text;
});

export class UserLocation {
  private constructor() {}

  private static readonly _ttl = 5 * 60 * 1000;

  private static _cached: Position | null = null;
  private static _cachedAt: number | null = null;
  /** The newest fix of this run; unlike [_cached] a forced refresh keeps it. */
  private static _newest: Position | null = null;

  /** Called when a fresh fix shows the phone is somewhere else than first thought. */
  static onMoved: (() => void) | null = null;

  /**
   * Keeps [p] as the phone's position. Every fix differs by a few metres, and
   * each new number reloaded the zone and the whole home feed, so a fix within
   * 100 m of the last one keeps the last one's coordinates.
   */
  private static _remember(p: Position): { position: Position; moved: boolean } {
    const before = UserLocation._newest;
    const moved = before != null && metresBetween(before, p) > 100;
    const position = before != null && !moved ? { ...p, latitude: before.latitude, longitude: before.longitude } : p;
    UserLocation._newest = position;
    UserLocation._cached = position;
    UserLocation._cachedAt = Date.now();
    return { position, moved };
  }

  /**
   * The picked delivery address's coordinates, mirrored here by
   * [deliveryPointProvider] so synchronous callers can see it too. Null when
   * no saved address has coordinates.
   */
  static selectedAddressPoint: LatLng | null = null;

  /**
   * The point every catalog request should be made against: the delivery
   * address first, the phone second.
   */
  static get discoveryPoint(): LatLng | null {
    const picked = UserLocation.selectedAddressPoint;
    if (picked != null) return picked;
    const p = UserLocation.lastKnown;
    return p == null ? null : { lat: p.latitude, lng: p.longitude };
  }

  /**
   * Last known position without waiting on the GPS stack. Used by synchronous
   * call sites (the repository, search) that cannot await a fix mid-request.
   *
   * Deliberately ignores [_ttl]: returning null past the TTL made callers
   * silently omit the coordinates — distances showed on a fresh launch and
   * then vanished five minutes later. [current] still refreshes on the TTL.
   */
  static get lastKnown(): Position | null {
    return UserLocation._cached;
  }

  /** TTL-aware view of the cache, used only to decide whether to hit the GPS stack again. */
  private static get _fresh(): Position | null {
    const at = UserLocation._cachedAt;
    if (UserLocation._cached == null || at == null) return null;
    return Date.now() - at > UserLocation._ttl ? null : UserLocation._cached;
  }

  /**
   * False until the splash is gone: lookups made while it plays (zone warm-up)
   * only use a permission already granted, so no dialog covers the splash.
   * `askStartupPermissions` turns it on after asking.
   */
  static mayAsk = false;

  static async current({ forceRefresh = false }: { forceRefresh?: boolean } = {}): Promise<Position | null> {
    if (!forceRefresh) {
      const fresh = UserLocation._fresh;
      if (fresh != null) return fresh;
    }
    // A forced lookup keeps the last position until the new one is in: cleared
    // first, every list asked for meanwhile went out with no place at all.

    try {
      if (!(await Location.hasServicesEnabledAsync())) return null;

      let permission = await Location.getForegroundPermissionsAsync();
      if (permission.status !== Location.PermissionStatus.GRANTED && permission.canAskAgain && UserLocation.mayAsk) {
        permission = await Location.requestForegroundPermissionsAsync();
      }
      if (permission.status !== Location.PermissionStatus.GRANTED) {
        return null;
      }

      // A fresh GPS fix can take several seconds, and the home feed waits on
      // this. The phone's last known position is instant and good enough to
      // pick the zone and sort by distance; a fresh fix replaces it behind it.
      const os = await Location.getLastKnownPositionAsync();
      const own = UserLocation._newest;
      const last = own != null && (own.timestamp ?? 0) >= (os?.timestamp ?? 0) ? own : os == null ? null : toPosition(os);
      if (last != null) {
        const { position } = UserLocation._remember(last);
        void UserLocation._refresh();
        return position;
      }

      return UserLocation._remember(await getCurrentPosition()).position;
    } catch {
      return null;
    }
  }

  /** A fresh fix now, or null when there is none to be had. */
  static async freshFix(): Promise<Position | null> {
    try {
      return UserLocation._remember(await getCurrentPosition()).position;
    } catch {
      return null;
    }
  }

  private static async _refresh(): Promise<void> {
    try {
      // The first guess can be hours old, from another town.
      if (UserLocation._remember(await getCurrentPosition()).moved) UserLocation.onMoved?.();
    } catch {
      // ignore
    }
  }
}
