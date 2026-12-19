import {
  Notifier,
  NotifierProvider,
  streamFromAsyncIterable,
  type Stream,
  type StreamSubscription,
} from '../../../core/state/riverpod';
import { AuthFailure, Failure, NotFoundFailure } from '../../../core/error/failures';
import type { ActiveOrderRtdbModel } from '../../../data/models/active_order_rtdb_model';
import type { OrderModel } from '../../../data/models/order_model';
import { orderRemoteDataSourceProvider, orderRtdbDataSourceProvider } from '../../../di/order_providers';
import { socketServiceProvider } from '../../../di/socket_providers';
import { OrderSocketEvent, type OrderSocketMessage } from '../../../platform/realtime/socket_service';
import { activeOrderViewModelProvider, knownRestaurantLocation, loadRestaurantLocation } from './active_order_viewmodel';

function trackingLog(message: string) {
  if (__DEV__) console.log(`[TRACKING] ${message}`);
}

/** flutter_polyline_points' PointLatLng. */
export class PointLatLng {
  constructor(
    readonly latitude: number,
    readonly longitude: number,
  ) {}
}

type TrackingFields = {
  order?: OrderModel | null;
  isLoading?: boolean;
  error?: string | null;
  riderLat?: number | null;
  riderLng?: number | null;
  heading?: number;
  speed?: number;
  accuracy?: number;
  restaurantLat?: number | null;
  restaurantLng?: number | null;
  customerLat?: number | null;
  customerLng?: number | null;
  polyline?: string | null;
  routePoints?: PointLatLng[];
  hasRiderFix?: boolean;
  lastUpdated?: number | null;
  isLocatingRider?: boolean;
  rtdbStatus?: string | null;
  dropOtp?: string | null;
  socketConnected?: boolean;
};

export class OrderTrackingState {
  readonly order: OrderModel | null;
  readonly isLoading: boolean;
  readonly error: string | null;

  /** Live rider position driven by Firebase RTDB active_orders node. */
  readonly riderLat: number | null;
  readonly riderLng: number | null;
  readonly heading: number;
  readonly speed: number;
  readonly accuracy: number;

  /** Waypoints and route polyline from RTDB. */
  readonly restaurantLat: number | null;
  readonly restaurantLng: number | null;
  readonly customerLat: number | null;
  readonly customerLng: number | null;
  readonly polyline: string | null;
  readonly routePoints: PointLatLng[];

  /**
   * True once riderLat/riderLng came from an actual rider fix rather than a
   * caller-side fallback. The map must not trim the route to a placeholder.
   */
  readonly hasRiderFix: boolean;

  readonly lastUpdated: number | null;
  readonly isLocatingRider: boolean;
  readonly rtdbStatus: string | null;

  /** Handover OTP — shown only while required and unverified. */
  readonly dropOtp: string | null;
  readonly socketConnected: boolean;

  constructor(p: TrackingFields = {}) {
    this.order = p.order ?? null;
    this.isLoading = p.isLoading ?? true;
    this.error = p.error ?? null;
    this.riderLat = p.riderLat ?? null;
    this.riderLng = p.riderLng ?? null;
    this.heading = p.heading ?? 0.0;
    this.speed = p.speed ?? 0.0;
    this.accuracy = p.accuracy ?? 0.0;
    this.restaurantLat = p.restaurantLat ?? null;
    this.restaurantLng = p.restaurantLng ?? null;
    this.customerLat = p.customerLat ?? null;
    this.customerLng = p.customerLng ?? null;
    this.polyline = p.polyline ?? null;
    this.routePoints = p.routePoints ?? [];
    this.hasRiderFix = p.hasRiderFix ?? false;
    this.lastUpdated = p.lastUpdated ?? null;
    this.isLocatingRider = p.isLocatingRider ?? false;
    this.rtdbStatus = p.rtdbStatus ?? null;
    this.dropOtp = p.dropOtp ?? null;
    this.socketConnected = p.socketConnected ?? false;
  }

  /** Dart `x ?? this.x` semantics: null / undefined keep the current value. */
  copyWith(p: TrackingFields & { clearError?: boolean }): OrderTrackingState {
    return new OrderTrackingState({
      order: p.order ?? this.order,
      isLoading: p.isLoading ?? this.isLoading,
      error: p.clearError ? null : (p.error ?? this.error),
      riderLat: p.riderLat ?? this.riderLat,
      riderLng: p.riderLng ?? this.riderLng,
      heading: p.heading ?? this.heading,
      speed: p.speed ?? this.speed,
      accuracy: p.accuracy ?? this.accuracy,
      restaurantLat: p.restaurantLat ?? this.restaurantLat,
      restaurantLng: p.restaurantLng ?? this.restaurantLng,
      customerLat: p.customerLat ?? this.customerLat,
      customerLng: p.customerLng ?? this.customerLng,
      polyline: p.polyline ?? this.polyline,
      routePoints: p.routePoints ?? this.routePoints,
      hasRiderFix: p.hasRiderFix ?? this.hasRiderFix,
      lastUpdated: p.lastUpdated ?? this.lastUpdated,
      isLocatingRider: p.isLocatingRider ?? this.isLocatingRider,
      rtdbStatus: p.rtdbStatus ?? this.rtdbStatus,
      dropOtp: p.dropOtp ?? this.dropOtp,
      socketConnected: p.socketConnected ?? this.socketConnected,
    });
  }
}

/** How long a socket fix keeps precedence. */
const SOCKET_FIX_TTL = 20000;

/** Subscribes to either a Stream (`.listen`) or a Dart `async*` port (AsyncIterable). */
function listenTo<T>(src: Stream<T> | AsyncIterable<T>, onData: (v: T) => void): StreamSubscription {
  const stream: Stream<T> =
    typeof (src as any).listen === 'function' ? (src as Stream<T>) : streamFromAsyncIterable(src as AsyncIterable<T>);
  return stream.listen(onData);
}

/** Live tracking for one order driven by Firebase Realtime Database. */
export class OrderTrackingViewModel extends Notifier<OrderTrackingState> {
  private rtdbSub: StreamSubscription | null = null;

  // Socket.IO (the one shared app-wide connection) is the primary live-location
  // source; RTDB supplies the server-precomputed route polyline that
  // location-update lacks. Both feed the same rider-position fields, so
  // whichever arrives moves the marker.
  private socketSub: StreamSubscription | null = null;

  // Sockets are an optimisation, not the contract — this polls REST as a
  // fallback for whenever the shared socket is disconnected.
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  // Refetches the road route from the rider's CURRENT position on a timer.
  // Without this the map drew the RTDB polyline, computed once at accept time
  // as restaurant→customer and never re-cut.
  private routeTimer: ReturnType<typeof setInterval> | null = null;

  /**
   * Once the REST route endpoint has answered, its polyline wins. The RTDB one is
   * the stale accept-time geometry. RTDB is still used for the rider's position.
   */
  private hasRestRoute = false;

  /** Guards against a stampede of route requests from several triggers. */
  private routeFetchInFlight = false;

  /**
   * When Socket.IO last delivered a rider position. The socket outranks the
   * other sources while it is genuinely live, but that authority has to EXPIRE,
   * or a dropped socket would freeze the marker for the rest of the delivery.
   */
  private lastSocketFixAt: number | null = null;

  private get socketFixIsFresh(): boolean {
    const at = this.lastSocketFixAt;
    return at != null && Date.now() - at < SOCKET_FIX_TTL;
  }

  private orderId = '';

  build(): OrderTrackingState {
    this.ref.onDispose(() => this.teardown());
    return new OrderTrackingState();
  }

  /**
   * Seeds the order once over REST, attaches ONE RTDB listener for the route,
   * and joins the shared socket's tracking room for live location + status.
   */
  async start(orderId: string): Promise<void> {
    if (this.orderId === orderId && this.pollTimer != null) return;
    this.teardown();
    this.orderId = orderId;
    this.state = new OrderTrackingState();

    // 1. REST fallback poll, in case the live sources stay silent. 4s: this is
    //    the only position source when the socket is down, and it only asks
    //    while the socket is disconnected, or until the order has loaded. It
    //    starts first, so one failed load no longer leaves the page dead.
    this.pollTimer = setInterval(() => {
      if (this.state.order == null || !this.ref.read(socketServiceProvider).isConnected) void this.refresh();
    }, 4000);
    // 2. Seed over REST; that also attaches the live sources.
    await this.refresh();
  }

  /** Joins the live sources once the order is known. Safe to call again. */
  private goLive(): void {
    const id = this.state.order?.id ?? '';
    // No poll timer: the order is over, or the page has moved on.
    if (id.length === 0 || this.pollTimer == null || this.socketSub != null) return;
    // RTDB for the route polyline + a location fallback.
    this.subscribeRtdb(id);
    // Shared socket for live location-update + order_status_update.
    this.joinSocket(id);
    // Road route from the rider's live position.
    void this.fetchRoute();
    // The route is what wipes behind the rider between socket pings, and a
    // long hold made the line look frozen and slow to appear.
    this.routeTimer ??= setInterval(() => {
      void this.fetchRoute();
    }, 8000);
  }

  /**
   * Pulls the current leg's road route. Silent on failure: the RTDB polyline
   * stays as the fallback, so a flaky route call degrades to the old behaviour
   * rather than clearing the line off the map.
   */
  private async fetchRoute(): Promise<void> {
    if (this.orderId.length === 0 || this.routeFetchInFlight) return;
    this.routeFetchInFlight = true;
    try {
      const data: Record<string, any> = await this.ref.read(orderRemoteDataSourceProvider).getRoute(this.orderId);

      // Position first, and independently of the geometry. `origin` is where the
      // backend believes the rider is (their last ping). Skipped once the socket
      // is feeding us positions: applying an older origin over them would jerk
      // the bike backwards.
      const origin = data['origin'];
      const isMap = origin != null && typeof origin === 'object';
      const oLat = isMap && typeof origin['lat'] === 'number' ? (origin['lat'] as number) : null;
      const oLng = isMap && typeof origin['lng'] === 'number' ? (origin['lng'] as number) : null;
      if (!this.socketFixIsFresh && oLat != null && oLng != null) {
        this.state = this.state.copyWith({ riderLat: oLat, riderLng: oLng, hasRiderFix: true });
      }

      const encoded = data['polyline'] != null ? String(data['polyline']) : '';
      if (encoded.length === 0) {
        trackingLog('Route endpoint returned no polyline yet');
        return;
      }
      if (encoded === this.state.polyline) return; // unchanged — skip the decode
      const points = decodePolyline(encoded);
      if (points.length < 2) return;
      this.hasRestRoute = true;

      trackingLog(
        `Route endpoint: target=${data['target']} ` +
          `${points.length} points, ${data['durationMins']} mins, ` +
          `origin=${oLat},${oLng}`,
      );
      this.state = this.state.copyWith({ polyline: encoded, routePoints: points });
    } catch (e) {
      trackingLog(`Route fetch failed (${e}) — keeping existing route`);
    } finally {
      this.routeFetchInFlight = false;
    }
  }

  /** Stops all live subscriptions — call from the screen's dispose. */
  stop(): void {
    this.teardown();
  }

  private joinSocket(orderId: string): void {
    const service = this.ref.read(socketServiceProvider);
    service.joinTracking(orderId);

    this.socketSub = service.orderEvents.listen((message: OrderSocketMessage) => {
      if (message.orderId != null && message.orderId !== this.orderId) return;
      switch (message.event) {
        case OrderSocketEvent.riderMoved: {
          const lat = message.lat;
          const lng = message.lng;
          if (lat != null && lng != null) {
            // Only the marker position changes here — the polyline is never
            // touched on a location update.
            this.state = this.state.copyWith({
              riderLat: lat,
              riderLng: lng,
              heading: message.heading,
              hasRiderFix: true,
              isLocatingRider: false,
              socketConnected: true,
            });
            this.lastSocketFixAt = Date.now();
            // First sign of the rider and still no line — ask immediately.
            if (this.state.routePoints.length === 0) void this.fetchRoute();
          }
          break;
        }
        case OrderSocketEvent.dropOtp: {
          const otp = message.otp;
          if (otp != null) this.state = this.state.copyWith({ dropOtp: otp, socketConnected: true });
          break;
        }
        case OrderSocketEvent.statusUpdate:
        case OrderSocketEvent.orderReady:
          // REST is authoritative for the normalized order — refetch rather
          // than patch from the socket payload.
          this.state = this.state.copyWith({ socketConnected: true });
          void this.refresh();
          // A status change can flip the route target (restaurant -> customer at
          // pickup), so don't wait for the next tick.
          void this.fetchRoute();
          break;
      }
    });
  }

  private refreshing: string | null = null;

  async refresh(): Promise<void> {
    const orderId = this.orderId;
    // One at a time per order: on a slow line the 4s poll piled up requests.
    if (orderId.length === 0 || this.refreshing === orderId) return;
    this.refreshing = orderId;
    try {
      const order: OrderModel = await this.ref.read(orderRemoteDataSourceProvider).getOrderModel(orderId);
      if (this.orderId !== orderId) return; // another order is being tracked now
      // Orders carry no restaurant location; the ETA estimate and the map's
      // restaurant pin both need it.
      if (order.restaurantLat == null && order.restaurantId.length > 0) {
        await loadRestaurantLocation(this.ref, order.restaurantId);
      }
      const shop = knownRestaurantLocation(order.restaurantId);
      const s = this.state;
      this.state = s.copyWith({
        order,
        isLoading: false,
        clearError: true,
        // order.riderLat comes from lastRiderLocation — genuine when set, but do
        // not let it clobber a fresher fix we already hold.
        riderLat: s.hasRiderFix ? s.riderLat : (order.riderLat ?? s.riderLat),
        riderLng: s.hasRiderFix ? s.riderLng : (order.riderLng ?? s.riderLng),
        hasRiderFix: s.hasRiderFix || order.riderLat != null,
        restaurantLat: order.restaurantLat ?? shop?.[0] ?? s.restaurantLat,
        restaurantLng: order.restaurantLng ?? shop?.[1] ?? s.restaurantLng,
        customerLat: order.dropLat ?? s.customerLat,
        customerLng: order.dropLng ?? s.customerLng,
      });

      // A rider just got assigned, or we still have no line — ask now.
      if (order.hasRider && this.state.routePoints.length === 0) void this.fetchRoute();

      // Pull handover OTP if relevant
      if (order.showDropOtp && this.state.dropOtp == null) {
        void this.fetchDropOtp();
      }

      if (!order.isActive) {
        this.teardown();
        void this.ref.read(activeOrderViewModelProvider.notifier).fetchActiveOrder();
      } else {
        this.goLive();
      }
    } catch (e) {
      if (this.orderId !== orderId) return;
      // Asking again will not help: no such order, or signed out.
      if (this.state.order == null && (e instanceof NotFoundFailure || e instanceof AuthFailure)) this.teardown();
      if (e instanceof Failure) {
        this.state = this.state.copyWith({ isLoading: false, error: e.message });
      } else {
        this.state = this.state.copyWith({ isLoading: false, error: 'Could not load tracking details.' });
      }
    } finally {
      if (this.refreshing === orderId) this.refreshing = null;
    }
  }

  private subscribeRtdb(orderMongoId: string): void {
    this.rtdbSub?.cancel();
    trackingLog(`Subscribing RTDB route/location for order ${orderMongoId}`);
    const rtdb = this.ref.read(orderRtdbDataSourceProvider);

    this.rtdbSub = listenTo<ActiveOrderRtdbModel | null>(rtdb.watchActiveOrder(orderMongoId), (rtdbData) => {
      if (rtdbData == null) {
        trackingLog('RTDB update: no data (node missing or order not yet picked up)');
        this.state = this.state.copyWith({ isLocatingRider: true, socketConnected: false });
        return;
      }

      let decodedPoints: PointLatLng[] = this.state.routePoints;
      const newPolyline = rtdbData.polyline;
      if (this.hasRestRoute) {
        // The route endpoint owns the GEOMETRY once it has answered, but this
        // tick still carries a position worth having. RTDB seeds boy_lat/boy_lng
        // with the RESTAURANT's coordinates at accept time, so take a live,
        // non-stale RTDB position unless the socket is fresher.
        const rtdbHasLiveFix = rtdbData.lat != null && rtdbData.lng != null && !rtdbData.isStale;
        const useRtdbPosition = rtdbHasLiveFix && !this.socketFixIsFresh;
        const s = this.state;

        this.state = s.copyWith({
          riderLat: useRtdbPosition ? rtdbData.lat : s.riderLat,
          riderLng: useRtdbPosition ? rtdbData.lng : s.riderLng,
          hasRiderFix: s.hasRiderFix || rtdbHasLiveFix,
          heading: rtdbData.heading,
          speed: rtdbData.speed,
          accuracy: rtdbData.accuracy,
          restaurantLat: rtdbData.restaurantLat ?? s.restaurantLat,
          restaurantLng: rtdbData.restaurantLng ?? s.restaurantLng,
          customerLat: rtdbData.customerLat ?? s.customerLat,
          customerLng: rtdbData.customerLng ?? s.customerLng,
          lastUpdated: rtdbData.lastUpdated ?? s.lastUpdated,
          isLocatingRider: rtdbData.isStale,
          rtdbStatus: rtdbData.status,
          socketConnected: true,
          clearError: true,
        });
        return;
      }
      if (newPolyline == null || newPolyline.length === 0) {
        trackingLog('RTDB update: polyline not populated yet for this order');
      } else if (newPolyline === this.state.polyline) {
        trackingLog(`RTDB update: polyline unchanged (${newPolyline.length} chars) — not re-decoding`);
      } else {
        try {
          decodedPoints = decodePolyline(newPolyline);
          trackingLog(
            `RTDB update: new polyline (${newPolyline.length} chars) decoded to ${decodedPoints.length} points` +
              (decodedPoints.length > 0
                ? ` — first=${decodedPoints[0].latitude},${decodedPoints[0].longitude} last=${decodedPoints[decodedPoints.length - 1].latitude},${decodedPoints[decodedPoints.length - 1].longitude}`
                : ''),
          );
        } catch (e) {
          trackingLog(`RTDB update: polyline decode FAILED: ${e} — keeping previous route`);
        }
      }

      const s = this.state;
      this.state = s.copyWith({
        // RTDB seeds boy_lat/boy_lng with the RESTAURANT's coordinates at accept
        // time, so it is only a position source until something real arrives.
        riderLat: s.hasRiderFix ? s.riderLat : (rtdbData.lat ?? s.riderLat),
        riderLng: s.hasRiderFix ? s.riderLng : (rtdbData.lng ?? s.riderLng),
        heading: rtdbData.heading,
        speed: rtdbData.speed,
        accuracy: rtdbData.accuracy,
        restaurantLat: rtdbData.restaurantLat ?? s.restaurantLat,
        restaurantLng: rtdbData.restaurantLng ?? s.restaurantLng,
        customerLat: rtdbData.customerLat ?? s.customerLat,
        customerLng: rtdbData.customerLng ?? s.customerLng,
        polyline: newPolyline ?? s.polyline,
        routePoints: decodedPoints,
        lastUpdated: rtdbData.lastUpdated ?? s.lastUpdated,
        isLocatingRider: rtdbData.isStale,
        rtdbStatus: rtdbData.status,
        socketConnected: true,
        clearError: true,
      });
    });
  }

  private async fetchDropOtp(): Promise<void> {
    try {
      const otp = await this.ref.read(orderRemoteDataSourceProvider).getDropOtp(this.orderId);
      if (otp != null) this.state = this.state.copyWith({ dropOtp: otp });
    } catch {
      // Non-fatal
    }
  }

  async cancel({ reason }: { reason?: string | null } = {}): Promise<string | null> {
    try {
      await this.ref.read(orderRemoteDataSourceProvider).cancelOrder(this.orderId, { reason });
      await this.refresh();
      return null;
    } catch (e) {
      if (e instanceof Failure) return e.message;
      return 'Could not cancel this order.';
    }
  }

  private teardown(): void {
    this.rtdbSub?.cancel();
    this.rtdbSub = null;
    this.socketSub?.cancel();
    this.socketSub = null;
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    if (this.routeTimer) clearInterval(this.routeTimer);
    this.routeTimer = null;
    this.hasRestRoute = false;
    this.lastSocketFixAt = null;
    this.routeFetchInFlight = false;
    if (this.orderId.length > 0) this.ref.read(socketServiceProvider).leaveTracking(this.orderId);
  }
}

export const orderTrackingProvider = NotifierProvider<OrderTrackingViewModel, OrderTrackingState>(
  () => new OrderTrackingViewModel(),
);

/** Decodes an encoded Google Polyline string into a list of [PointLatLng] coordinates. */
function decodePolyline(encoded: string): PointLatLng[] {
  const poly: PointLatLng[] = [];
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;

  while (index < len) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      if (index >= len) throw new RangeError('Invalid polyline');
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      if (index >= len) throw new RangeError('Invalid polyline');
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    poly.push(new PointLatLng(lat / 1e5, lng / 1e5));
  }
  return poly;
}
