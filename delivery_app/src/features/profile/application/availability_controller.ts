import * as Location from 'expo-location';

import { Notifier, NotifierProvider, type StreamSubscription } from '../../../core/state/riverpod';
import { Result, AppError, CashLimitError, NetworkError } from '../../../core/error/result';
import { locationServiceProvider, type Position } from '../../../core/services/location_service';
import { RiderOnlineService } from '../../../core/services/rider_online_service';
import { socketServiceProvider, offerLog } from '../../../core/services/socket_service';
import { AuthAuthenticated } from '../../auth/application/auth_state';
import { authControllerProvider } from '../../auth/application/auth_controller';
import { ordersControllerProvider } from '../../orders/application/orders_controller';
import { OrdersLoaded } from '../../orders/application/orders_state';
import { ProfileRepository, profileRepositoryProvider } from '../data/profile_repository';

/** geolocator's Position from an expo-location fix (same mapping as LocationService). */
function toPosition(l: Location.LocationObject): Position {
  return {
    latitude: l.coords.latitude,
    longitude: l.coords.longitude,
    accuracy: l.coords.accuracy ?? 0,
    altitude: l.coords.altitude ?? 0,
    heading: l.coords.heading ?? 0,
    speed: l.coords.speed ?? 0,
    timestamp: new Date(l.timestamp),
  };
}

/** `Geolocator.getCurrentPosition()`. */
async function getCurrentPosition(): Promise<Position> {
  return toPosition(await Location.getCurrentPositionAsync());
}

/** Resolves to null if [p] has not settled within [ms]. */
function withTimeout<T>(p: Promise<T | null>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

/** `Geolocator.getLastKnownPosition()`. */
async function getLastKnownPosition(): Promise<Position | null> {
  const l = await Location.getLastKnownPositionAsync();
  return l == null ? null : toPosition(l);
}

export class AvailabilityController extends Notifier<boolean> {
  private _repository!: ProfileRepository;
  private _positionSub: StreamSubscription | null = null;
  private _keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private _lastPing = new Date(0);
  private _toggling = false;

  build(): boolean {
    this._repository = this.ref.read(profileRepositoryProvider);
    const authState = this.ref.read(authControllerProvider);
    const startedOnline = authState instanceof AuthAuthenticated && authState.user.isOnline;

    this.ref.onDispose(() => {
      this._positionSub?.cancel();
      if (this._keepAliveTimer) clearInterval(this._keepAliveTimer);
      // Covers logout, which tears this controller down without going through
      // goOffline — otherwise the service and its notification outlive the
      // session, claiming a signed-out rider is online.
      void RiderOnlineService.stop();
    });

    if (authState instanceof AuthAuthenticated) {
      queueMicrotask(() => {
        if (startedOnline) void this._startTracking();
        // Always: a trip in progress has to show even for a rider who opened
        // the app offline. Offline, the poll only looks for that trip.
        this.ref.read(ordersControllerProvider.notifier).startPolling();
      });
    } else {
      // Offline at start, the trip is still loaded: an accepted delivery stays
      // the rider's online or offline, and used to appear only after some
      // socket event happened to refresh it.
      queueMicrotask(() => this.ref.read(ordersControllerProvider.notifier).startTripPolling());
    }
    return startedOnline;
  }

  async toggle(): Promise<Result<void, AppError>> {
    // Guards a double-tap: toggle() checks `state` before any await, so two
    // rapid taps both saw it false and both called goOnline(), which called
    // RiderOnlineService.start() twice — same notification ID, but posting it
    // twice is what made it show as "updated 2x" in the shade on some OEMs.
    if (this._toggling) {
      // The switch already shows the new state (optimistic), so a second tap
      // while the call is in flight is simply ignored — no "Please wait".
      return Result.success(undefined);
    }
    this._toggling = true;
    try {
      if (this.state) {
        return await this.goOffline();
      }
      return await this.goOnline();
    } finally {
      this._toggling = false;
    }
  }

  async goOnline(): Promise<Result<void, AppError>> {
    const locationService = this.ref.read(locationServiceProvider);
    const hasPermission = await locationService.ensurePermissions();
    if (!hasPermission) {
      return Result.failure(new NetworkError('Location permission is required to go online'));
    }

    // Optimistic: the switch flips now, and flips back if the server refuses.
    // Going online used to wait first for a fresh GPS fix with no timeout —
    // indoors that is tens of seconds of a frozen toggle.
    this.state = true;

    // Any fix will do for the first ping: the one we already hold, the OS's
    // last known, else a fresh fix capped at a few seconds. Tracking sends a
    // precise one moments later anyway.
    let position: Position | null = locationService.lastPosition ?? null;
    if (position == null) {
      position = await withTimeout(getLastKnownPosition().catch(() => null), 1500);
    }
    if (position == null) {
      position = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
          .then(toPosition)
          .catch(() => null),
        4000,
      );
    }
    if (position != null) locationService.lastPosition = position;

    const result = await this._repository.updateAvailability(true, {
      lat: position?.latitude,
      lng: position?.longitude,
    });
    return result.when<Result<void, AppError>>({
      success: () => {
        this.ref.read(ordersControllerProvider.notifier).startPolling();
        void this._startTracking();
        return Result.success(undefined);
      },
      failure: (error) => {
        this.state = false;
        if (error instanceof CashLimitError) this.ref.read(cashLimitBlockProvider.notifier).show(error);
        return Result.failure(error);
      },
    });
  }

  async goOffline(): Promise<Result<void, AppError>> {
    const result = await this._repository.updateAvailability(false);
    return result.when<Result<void, AppError>>({
      success: () => {
        this._stopTracking();
        // No more offers, but a trip in hand keeps refreshing.
        this.ref.read(ordersControllerProvider.notifier).startTripPolling();
        this.state = false;
        return Result.success(undefined);
      },
      // The UI used to flip to Offline whatever the server said, so a failed
      // call left a rider believing they had stopped while dispatch kept
      // offering them orders. Stay Online and surface the error instead.
      failure: (error) => {
        offerLog(`go offline FAILED: ${error.message} — still online as far as dispatch is concerned`);
        return Result.failure(error);
      },
    });
  }

  private async _startTracking(): Promise<void> {
    // Ask Android to stop freezing us first. Everything below — the position
    // stream and the keep-alive ping — silently stops running once the process
    // is backgrounded without this, which is what let riders go stale and drop
    // out of dispatch while believing they were online.
    const keptAlive = await RiderOnlineService.start();

    const locationService = this.ref.read(locationServiceProvider);
    // With our own "You're online" service up, location rides on it; the
    // location plugin's own service would post a second "You are online".
    locationService.startTracking({ ownForegroundService: !keptAlive });
    this._positionSub?.cancel();
    this._positionSub = locationService.positionStream.listen((p: Position) => this._onPosition(p));

    // The position stream only emits on movement (distanceFilter), so a
    // stationary rider would otherwise never refresh lastLocationAt and
    // silently drop out of dispatch once the backend's GPS staleness
    // window elapses. Ping on a timer too, independent of movement.
    if (this._keepAliveTimer) clearInterval(this._keepAliveTimer);
    this._keepAliveTimer = setInterval(() => void this._pingLocation(), 3 * 60 * 1000);
    // Ping immediately as well. build() starts tracking for a rider who was
    // already online without ever taking a fix (unlike goOnline, which calls
    // getCurrentPosition), so without this their first ping is 3 minutes away
    // at best — and never, if they don't move.
    void this._pingLocation();
  }

  /**
   * Refreshes lastLocationAt server-side so dispatch keeps considering this rider.
   *
   * Resolving a position here rather than bailing on null is the whole point:
   * LocationService.lastPosition stays null until the movement-gated stream first
   * emits, which never happens for a rider who resumed the app already-online and
   * hasn't moved 15m. Those riders were being dropped from every order offer, so
   * they never even received the new-order push.
   */
  private async _pingLocation(): Promise<void> {
    const service = this.ref.read(locationServiceProvider);
    let pos: Position | null = service.lastPosition ?? (await getLastKnownPosition());
    if (pos == null) {
      try {
        pos = await getCurrentPosition();
      } catch {
        offerLog('availability ping SKIPPED — no GPS fix available; dispatch cannot place this rider');
        return; // No fix available at all — nothing useful to report.
      }
    }
    const fix = pos;
    service.lastPosition = fix;
    this._lastPing = new Date();
    const result = await this._repository.updateAvailability(true, {
      lat: fix.latitude,
      lng: fix.longitude,
    });
    // Dispatch drops any rider whose server-side GPS is older than 45 minutes,
    // and a dropped rider is never sent the offer at all. When no alert
    // arrives, this line is what says whether the server actually knows where
    // this partner is.
    result.when({
      success: () => offerLog(`availability ping ok — online at ${fix.latitude}, ${fix.longitude}`),
      failure: (e) => {
        offerLog(`availability ping FAILED: ${e.message} — dispatch will treat this rider as stale`);
        // Over the cash limit mid-shift: the server has taken this rider off
        // duty, so the app must not keep claiming they are online.
        if (e instanceof CashLimitError) {
          this._stopTracking();
          this.ref.read(ordersControllerProvider.notifier).stopPolling();
          this.state = false;
          this.ref.read(cashLimitBlockProvider.notifier).show(e);
        }
      },
    });
  }

  private _stopTracking(): void {
    this._positionSub?.cancel();
    this._positionSub = null;
    if (this._keepAliveTimer) clearInterval(this._keepAliveTimer);
    this._keepAliveTimer = null;
    this.ref.read(locationServiceProvider).stopTracking();

    // The notification must go the moment the rider goes offline. A lingering
    // "You're online" is both a lie and a battery drain, and it is the single
    // fastest way to get uninstalled.
    void RiderOnlineService.stop();
  }

  private _onPosition(position: Position): void {
    const now = new Date();
    if (now.getTime() - this._lastPing.getTime() < 4000) return;
    this._lastPing = now;

    void this._repository.updateAvailability(true, {
      lat: position.latitude,
      lng: position.longitude,
    });

    const ordersState = this.ref.read(ordersControllerProvider);
    if (ordersState instanceof OrdersLoaded && ordersState.currentOrder != null) {
      this.ref.read(socketServiceProvider).sendLocationUpdate({
        orderId: ordersState.currentOrder.id,
        lat: position.latitude,
        lng: position.longitude,
        heading: position.heading,
        speed: position.speed,
        accuracy: position.accuracy,
      });
    }
  }
}

export const availabilityControllerProvider = NotifierProvider<AvailabilityController, boolean>(
  () => new AvailabilityController(),
);

/** The cash-limit block to show the rider ("deposit cash first"), or null. */
export class CashLimitBlock extends Notifier<CashLimitError | null> {
  build(): CashLimitError | null {
    return null;
  }

  show(error: CashLimitError): void {
    this.state = error;
  }
  clear(): void {
    this.state = null;
  }
}

export const cashLimitBlockProvider = NotifierProvider<CashLimitBlock, CashLimitError | null>(
  () => new CashLimitBlock(),
);
