import { Notifier, NotifierProvider, type Ref, type StreamSubscription } from '../../../core/state/riverpod';
import { OrderModel } from '../../../data/models/order_model';
import { catalogRemoteDataSourceProvider } from '../../../di/catalog_providers';
import { orderRemoteDataSourceProvider } from '../../../di/order_providers';
import { socketServiceProvider } from '../../../di/socket_providers';
import type { OrderSocketMessage } from '../../../platform/realtime/socket_service';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';

export class ActiveOrderState {
  readonly activeOrder: OrderModel | null;
  readonly isLoading: boolean;
  /** The order being followed, when the latest fetch found it cancelled. */
  readonly cancelledOrder: OrderModel | null;

  constructor(p: { activeOrder?: OrderModel | null; isLoading?: boolean; cancelledOrder?: OrderModel | null } = {}) {
    this.cancelledOrder = p.cancelledOrder ?? null;
    this.activeOrder = p.activeOrder ?? null;
    this.isLoading = p.isLoading ?? false;
  }

  copyWith(p: { activeOrder?: OrderModel | null; isLoading?: boolean; clearActiveOrder?: boolean }): ActiveOrderState {
    return new ActiveOrderState({
      activeOrder: p.clearActiveOrder ? null : (p.activeOrder ?? this.activeOrder),
      isLoading: p.isLoading ?? this.isLoading,
      cancelledOrder: this.cancelledOrder,
    });
  }
}

export class ActiveOrderViewModel extends Notifier<ActiveOrderState> {
  private pollingTimer: ReturnType<typeof setInterval> | null = null;
  private socketSub: StreamSubscription | null = null;
  private joinedOrderId: string | null = null;

  /**
   * Orders cancelled this session. Kept out of the card even when a fetch
   * already in flight, or a cached list, still calls them active.
   */
  private readonly dismissed = new Set<string>();

  /**
   * Drops a cancelled order from the floating card at once — before the
   * customer lands on Home, so it is never there to flash and vanish.
   */
  dismiss(orderId: string): void {
    this.dismissed.add(orderId);
    if (this.state.activeOrder?.id === orderId) {
      this.state = new ActiveOrderState();
      this.leaveRoom();
      this.stopPolling();
    }
  }

  build(): ActiveOrderState {
    this.ref.onDispose(() => {
      if (this.pollingTimer) clearInterval(this.pollingTimer);
      this.socketSub?.cancel();
      const id = this.joinedOrderId;
      if (id != null) this.ref.read(socketServiceProvider).leaveTracking(id);
    });

    const user = this.ref.watch(authViewModelProvider).value;

    if (user != null) {
      queueMicrotask(() => void this.fetchActiveOrder());
      this.socketSub ??= this.ref.read(socketServiceProvider).orderEvents.listen((message: OrderSocketMessage) => {
        if (__DEV__) console.log(`[TRACKING] Socket Event Received: ${message.event}`);
        void this.fetchActiveOrder();
      });
    } else {
      this.stopPolling();
      this.leaveRoom();
    }

    return new ActiveOrderState();
  }

  async fetchActiveOrder(_opts: { isRefresh?: boolean } = {}): Promise<void> {
    try {
      if (__DEV__) console.log('[HOME] Loading active order');
      if (__DEV__) console.log('[HOME] Orders API called');

      const result = await this.ref.read(orderRemoteDataSourceProvider).getOrderModels({ page: 1 });
      if (__DEV__) console.log(`[HOME] API response: ${result.orders.length} orders found`);

      const followedId = this.state.activeOrder?.id;
      const cancelled = result.orders.find(
        (o: OrderModel) => o.id === followedId && o.isCancelled && !this.dismissed.has(o.id),
      );
      if (cancelled != null) {
        this.state = new ActiveOrderState({ cancelledOrder: cancelled });
      }

      const activeList = result.orders.filter((o: OrderModel) => o.isActive && !this.dismissed.has(o.id));

      if (activeList.length > 0) {
        const latestActive = activeList[0];
        // The order payload carries neither road time nor the restaurant's
        // location, so before a rider is assigned there is nothing to
        // estimate the ETA from. Look the restaurant's location up once.
        if (
          (latestActive.eta.minutes ?? 0) <= 0 &&
          latestActive.estimatedMinutes == null &&
          latestActive.restaurantId.length > 0
        ) {
          await loadRestaurantLocation(this.ref, latestActive.restaurantId);
        }
        if (__DEV__) {
          console.log(`[HOME] Active order found: ID ${latestActive.id}`);
          console.log(`[HOME] Current status: ${latestActive.orderStatus}`);
          console.log(`[HOME] ETA: ${latestActive.etaLabel ?? 'Calculating...'}`);
          console.log('[HOME] Widget visible = true');
        }

        this.state = this.state.copyWith({ activeOrder: latestActive, isLoading: false });

        this.joinRoom(latestActive.id);
        this.startPolling();
      } else {
        if (__DEV__) console.log('[HOME] Widget visible = false');
        if (this.state.activeOrder != null) {
          if (__DEV__) console.log('[HOME] Active order completed/cancelled. Clearing floating widget.');
          this.state = new ActiveOrderState();
        }
        this.leaveRoom();
        this.stopPolling();
      }
    } catch (e) {
      if (__DEV__) console.log(`[HOME] Fetch active order failed: ${e}`);
    }
  }

  /**
   * Joins the shared socket's tracking room for [orderId], switching rooms
   * if a different order just became the active one.
   */
  private joinRoom(orderId: string): void {
    if (this.joinedOrderId === orderId) return;
    const service = this.ref.read(socketServiceProvider);
    const previous = this.joinedOrderId;
    if (previous != null) service.leaveTracking(previous);
    service.joinTracking(orderId);
    this.joinedOrderId = orderId;
    if (__DEV__) console.log(`[TRACKING] Joined tracking room for ${orderId}`);
  }

  private leaveRoom(): void {
    const id = this.joinedOrderId;
    if (id == null) return;
    this.ref.read(socketServiceProvider).leaveTracking(id);
    this.joinedOrderId = null;
  }

  private startPolling(): void {
    this.pollingTimer ??= setInterval(() => {
      void this.fetchActiveOrder();
    }, 10000);
  }

  private stopPolling(): void {
    if (this.pollingTimer) clearInterval(this.pollingTimer);
    this.pollingTimer = null;
  }
}

export const activeOrderViewModelProvider = NotifierProvider<ActiveOrderViewModel, ActiveOrderState>(
  () => new ActiveOrderViewModel(),
);

// ---------------------------------------------------------------------------
// OrderModel.restaurantLocations access.
// Dart: `static final restaurantLocations = <String, (double, double)>{}`.
// Works whether the model port stores it as a Map or a plain object, with the
// record as a `[lat, lng]` tuple.
// ---------------------------------------------------------------------------

function locationsStore(): any {
  return (OrderModel as any).restaurantLocations;
}

/** `OrderModel.restaurantLocations[id]` as `[lat, lng]`, or null. */
export function knownRestaurantLocation(restaurantId: string): [number, number] | null {
  const store = locationsStore();
  if (store == null) return null;
  const v = store instanceof Map ? store.get(restaurantId) : store[restaurantId];
  if (v == null) return null;
  if (Array.isArray(v)) return [v[0], v[1]];
  // A record ported as an object ({ $1, $2 } / { 0, 1 } / { lat, lng }).
  const lat = v.$1 ?? v[0] ?? v.lat;
  const lng = v.$2 ?? v[1] ?? v.lng;
  return lat != null && lng != null ? [lat, lng] : null;
}

function hasRestaurantLocation(restaurantId: string): boolean {
  const store = locationsStore();
  if (store == null) return false;
  return store instanceof Map ? store.has(restaurantId) : Object.prototype.hasOwnProperty.call(store, restaurantId);
}

function setRestaurantLocation(restaurantId: string, lat: number, lng: number) {
  let store = locationsStore();
  if (store == null) {
    store = {};
    (OrderModel as any).restaurantLocations = store;
  }
  if (store instanceof Map) store.set(restaurantId, [lat, lng]);
  else store[restaurantId] = [lat, lng];
}

function tryParseDouble(v: unknown): number | null {
  const s = `${v ?? ''}`.trim();
  if (s.length === 0) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Fills [OrderModel.restaurantLocations] for [restaurantId] from the
 * restaurant API, once; orders arrive without the restaurant's location.
 */
export async function loadRestaurantLocation(ref: Ref, restaurantId: string): Promise<void> {
  if (hasRestaurantLocation(restaurantId)) return;
  try {
    const r = await ref.read(catalogRemoteDataSourceProvider).getRestaurantDetail(restaurantId);
    if (r == null) return;
    const loc = r['location'];
    const coords = loc != null && typeof loc === 'object' ? (loc as any)['coordinates'] : undefined;
    const isList = Array.isArray(coords) && coords.length >= 2;
    const lat = isList ? tryParseDouble(coords[1]) : tryParseDouble(r['latitude'] ?? r['lat'] ?? '');
    const lng = isList ? tryParseDouble(coords[0]) : tryParseDouble(r['longitude'] ?? r['lng'] ?? '');
    if (lat != null && lng != null && (lat !== 0 || lng !== 0)) {
      setRestaurantLocation(restaurantId, lat, lng);
    }
  } catch {
    // ignored
  }
}
