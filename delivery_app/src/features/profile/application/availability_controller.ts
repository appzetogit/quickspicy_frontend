import { AppState } from 'react-native';
import * as Location from 'expo-location';

import { Notifier, NotifierProvider, type StreamSubscription } from '../../../core/state/riverpod';
import { Result, AppError, AutoOfflineError, CashLimitError, NetworkError, PhotoRequiredError } from '../../../core/error/result';
import { locationServiceProvider, type Position } from '../../../core/services/location_service';
import { RiderOnlineService } from '../../../core/services/rider_online_service';
import { socketServiceProvider, offerLog } from '../../../core/services/socket_service';
import { AuthAuthenticated } from '../../auth/application/auth_state';
import { authControllerProvider } from '../../auth/application/auth_controller';
import { ordersControllerProvider } from '../../orders/application/orders_controller';
import { OrdersLoaded, type OrdersState } from '../../orders/application/orders_state';
import { ProfileRepository, profileRepositoryProvider, type DutyPhotoStatus } from '../data/profile_repository';
import { askDutyPhoto } from '../presentation/widgets/duty_photo_dialog';
import { showSnackBar } from '../../../ui/overlay';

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

/** Metres between two fixes; flat-earth is exact enough over a few streets. */
export function movedMetres(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const x = (b.longitude - a.longitude) * Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(x, b.latitude - a.latitude) * 111320;
}

export class AvailabilityController extends Notifier<boolean> {
  private _repository!: ProfileRepository;
  private _positionSub: StreamSubscription | null = null;
  private _keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private _stopTripWatch: (() => void) | null = null;
  private _lastPing = new Date(0);
  private _toggling = false;
  private _lastSent: Position | null = null;
  /** Set while going offline: a ping says "online", and one landing late undid it. */
  private _goingOffline = false;
  private _pingInFlight: Promise<unknown> | null = null;

  build(): boolean {
    this._repository = this.ref.read(profileRepositoryProvider);
    const authState = this.ref.read(authControllerProvider);
    const startedOnline = authState instanceof AuthAuthenticated && authState.user.isOnline;

    const locationService = this.ref.read(locationServiceProvider);
    this._goingOffline = false;
    this._lastSent = null;

    // Android only lets the background half start with the app in front, and
    // while the app was away the timers stood still: catch up on both.
    const appState = AppState.addEventListener('change', (s) => {
      if (s !== 'active' || !this._positionSub) return;
      void this._keepAlive();
      void this._pingLocation();
    });

    this.ref.onDispose(() => {
      appState.remove();
      this._positionSub?.cancel();
      this._positionSub = null;
      this._stopTripWatch?.();
      this._stopTripWatch = null;
      if (this._keepAliveTimer) clearInterval(this._keepAliveTimer);
      this._keepAliveTimer = null;
      // Covers logout, which resets this controller without going through
      // goOffline — otherwise the service and its notification outlive the
      // session, claiming a signed-out rider is online.
      locationService.stopTracking();
      void RiderOnlineService.stop();
    });

    // Left running by a session the app was killed in.
    if (!startedOnline) void locationService.stopBackgroundTask();

    if (authState instanceof AuthAuthenticated) {
      queueMicrotask(() => {
        if (startedOnline) void this._startTracking();
        // Always: a trip in progress has to show even for a rider who opened
        // the app offline. Offline, the poll only looks for that trip.
        this.ref.read(ordersControllerProvider.notifier).startPolling();
      });
    }
    // Signed out there is nothing to load; main.tsx resets this on sign-in.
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

  /** Today's photo, or null when the server did not say in time. */
  private async _photoStatus(): Promise<DutyPhotoStatus | null> {
    const call = this._repository.getDutyPhotoStatus().then((r) =>
      r.when<DutyPhotoStatus | null>({ success: (status) => status, failure: () => null }),
    );
    return withTimeout(call, 5000);
  }

  /** Asks for the photo. False only when it is mandatory and was not taken. */
  private _takePhoto(required: boolean): Promise<boolean> {
    return askDutyPhoto({
      required,
      upload: async (photo) => {
        const at = this.ref.read(locationServiceProvider).lastPosition;
        const result = await this._repository.uploadDutyPhoto(photo, at == null ? null : { lat: at.latitude, lng: at.longitude });
        const failed = result.when({ success: () => false, failure: () => true });
        // Its reply was lost but the photo arrived, or the admin has just
        // turned photos off: either way nothing more is asked of the rider.
        if (failed && (await this._photoStatus())?.askNow === false) return Result.success(undefined);
        return result;
      },
    });
  }

  async goOnline(): Promise<Result<void, AppError>> {
    // No answer is not a way round it: the server refuses to go online itself.
    const photo = await this._photoStatus();
    if (photo?.askNow && !(await this._takePhoto(photo.required))) {
      return Result.failure(new PhotoRequiredError('Take your photo to go online.'));
    }
    const result = await this._goOnline();
    const refused = result.when<AppError | null>({ success: () => null, failure: (e) => e });
    if (!(refused instanceof PhotoRequiredError)) return result;
    return (await this._takePhoto(true)) ? this._goOnline() : result;
  }

  private async _goOnline(): Promise<Result<void, AppError>> {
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
    this._goingOffline = true;
    let result: Awaited<ReturnType<ProfileRepository['updateAvailability']>>;
    try {
      if (this._pingInFlight != null) await withTimeout(this._pingInFlight.then(() => null), 5000);
      result = await this._repository.updateAvailability(false);
    } finally {
      this._goingOffline = false;
    }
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
    const locationService = this.ref.read(locationServiceProvider);
    // Before tracking starts, so it starts at the right speed.
    this._stopTripWatch?.();
    locationService.setOnTrip(false);
    this._stopTripWatch = this.ref.listen<OrdersState>(
      ordersControllerProvider,
      (_prev, orders) => this._matchGpsToTrip(orders),
      { fireImmediately: true },
    );
    locationService.startTracking();
    void this._keepAlive();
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
   * Keeps positions coming with the app off screen. Our own service only kept
   * the process alive: the location watch and every timer still stopped, so
   * riders went stale and dropped out of dispatch while shown as online. Only
   * one of the two runs, or the rider sees two "online" notifications.
   */
  private async _keepAlive(): Promise<void> {
    if (await this.ref.read(locationServiceProvider).startBackgroundTask()) {
      void RiderOnlineService.stop();
    } else if (this._positionSub) {
      await RiderOnlineService.start();
    }
  }

  /**
   * Fast GPS only while a trip is open. Loading and failed states say nothing
   * about the trip, so they change nothing. When Android refuses the restart
   * (the app is not in front) the old speed carries on until [_keepAlive]
   * runs again as the rider opens the app.
   */
  private _matchGpsToTrip(orders: OrdersState): void {
    if (!(orders instanceof OrdersLoaded)) return;
    const service = this.ref.read(locationServiceProvider);
    if (!service.setOnTrip(orders.currentOrder != null)) return;
    void service.startBackgroundTask().then((started) => {
      if (started) void RiderOnlineService.stop();
    });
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
    // An old fix sent as the current one told dispatch the rider was still
    // where they had been; ask the phone again first.
    const held = service.lastPosition;
    const fresh = held?.receivedAt != null && Date.now() - held.receivedAt < 60000;
    let pos: Position | null = (fresh ? held : await service.freshPosition()) ?? held ?? (await getLastKnownPosition());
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
    await this._sendPing(fix);
  }

  private async _sendPing(fix: Position): Promise<void> {
    if (this._goingOffline || !this._positionSub) return;
    this._lastPing = new Date();
    this._lastSent = fix;
    const call = this._repository.updateAvailability(true, { lat: fix.latitude, lng: fix.longitude, ping: true });
    this._pingInFlight = call;
    const result = await call;
    if (this._pingInFlight === call) this._pingInFlight = null;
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
        // The server had already closed this shift and will not open another
        // without today's photo, or without the rider's own tap after the
        // night's automatic offline. A trip in hand keeps refreshing.
        if (e instanceof PhotoRequiredError || e instanceof AutoOfflineError) {
          this._stopTracking();
          this.ref.read(ordersControllerProvider.notifier).startTripPolling();
          this.state = false;
          showSnackBar({
            message: e instanceof AutoOfflineError ? e.message : 'You are offline. Go online again to take today’s photo.',
          });
        }
      },
    });
  }

  private _stopTracking(): void {
    this._positionSub?.cancel();
    this._positionSub = null;
    this._stopTripWatch?.();
    this._stopTripWatch = null;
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
    const since = now.getTime() - this._lastPing.getTime();
    if (since < 4000) return;
    // Standing still, once a minute is enough to stay in dispatch. A little
    // under, or a fix arriving a moment early skips a whole minute.
    if (since < 55000 && this._lastSent != null && movedMetres(this._lastSent, position) < 15) return;
    void this._sendPing(position);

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
