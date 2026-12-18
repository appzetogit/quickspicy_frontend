import { Notifier, NotifierProvider, type StreamSubscription } from '../../../core/state/riverpod';
import type { AppError, Result } from '../../../core/error/result';
import { socketServiceProvider } from '../../../core/services/socket_service';
import { availabilityControllerProvider } from '../../profile/application/availability_controller';
import { earningAddonsProvider } from '../../wallet/application/earning_addons_controller';
import type { DeliveryOrder } from '../data/models/delivery_order';
import { ordersRepositoryProvider, type LiveAt, type OrdersRepository } from '../data/orders_repository';
import { OrdersError, OrdersInitial, OrdersLoaded, OrdersLoading, type OrdersState } from './orders_state';
import { pendingCustomerRatingControllerProvider } from './pending_customer_rating_controller';

type Json = Record<string, any>;
type OrderResult = Result<DeliveryOrder, AppError>;

export class OrdersController extends Notifier<OrdersState> {
  private repository!: OrdersRepository;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private newOrderSub: StreamSubscription | null = null;
  private orderClaimedSub: StreamSubscription | null = null;
  private orderDeassignedSub: StreamSubscription | null = null;
  private orderStatusSub: StreamSubscription | null = null;
  private orderReadySub: StreamSubscription | null = null;
  private connectionSub: StreamSubscription | null = null;

  build(): OrdersState {
    this.repository = this.ref.read(ordersRepositoryProvider);

    const socket = this.ref.read(socketServiceProvider);
    this.newOrderSub = socket.onNewOrderAvailable.listen(() => void this.refreshAvailable());
    this.orderClaimedSub = socket.onOrderClaimed.listen(() => void this.refreshAvailable());
    this.orderDeassignedSub = socket.onOrderDeassigned.listen((data: Json) => {
      this.leaveTrackingIfActive(data);
      void this.refreshAvailable();
      // refreshAvailable does nothing while a trip is open, and the trip taken
      // away may be one of several the rider is carrying.
      void this.refreshCurrent();
    });
    this.orderStatusSub = socket.onOrderStatusUpdate.listen(() => void this.refreshCurrent());
    this.orderReadySub = socket.onOrderReady.listen(() => void this.refreshCurrent());
    // Resume live-location sharing for every open trip after a reconnect.
    this.connectionSub = socket.onConnectionChange.listen((connected: boolean) => {
      if (!connected) return;
      const current = this.state;
      if (!(current instanceof OrdersLoaded)) return;
      for (const order of current.activeOrders) {
        socket.joinTracking(order.id);
      }
    });

    this.ref.onDispose(() => {
      if (this.pollTimer) clearInterval(this.pollTimer);
      this.newOrderSub?.cancel();
      this.orderClaimedSub?.cancel();
      this.orderDeassignedSub?.cancel();
      this.orderStatusSub?.cancel();
      this.orderReadySub?.cancel();
      this.connectionSub?.cancel();
    });

    return new OrdersInitial();
  }

  /**
   * `GET /orders/current` and `GET /orders/available` don't project
   * `deliveryVerification`, so a routine refresh always reports OTP as
   * not-required. Never let that silently clear an OTP requirement we already
   * learned about from reachedDrop/verifyDropOtp responses — otherwise a
   * background refresh mid-delivery would let the driver complete the order
   * without ever verifying it.
   */
  private preserveOtpState(previousCurrent: DeliveryOrder | null | undefined, fresh: DeliveryOrder): DeliveryOrder {
    if (previousCurrent == null || previousCurrent.id !== fresh.id) return fresh;
    if (previousCurrent.dropOtpRequired && !fresh.dropOtpRequired) {
      return fresh.copyWith({
        dropOtpRequired: true,
        dropOtpVerified: previousCurrent.dropOtpVerified,
      });
    }
    return fresh;
  }

  /**
   * On a fresh app start (or provider rebuild) there's no previousCurrent to
   * fall back on, so preserveOtpState can't protect against `/orders/current`'s
   * stripped `deliveryVerification`. If the order is already at the drop step
   * in that situation, hydrate the real OTP state from `GET /orders/:orderId`.
   */
  private async hydrateOtpState(
    previousCurrent: DeliveryOrder | null | undefined,
    fresh: DeliveryOrder,
  ): Promise<DeliveryOrder> {
    if (previousCurrent != null && previousCurrent.id === fresh.id) {
      return this.preserveOtpState(previousCurrent, fresh);
    }
    if (fresh.currentPhase === 'at_drop') {
      const detailsResult = await this.repository.getOrderDetails(fresh.id);
      return detailsResult.when<DeliveryOrder>({
        success: (full) => full,
        failure: () => fresh,
      });
    }
    return fresh;
  }

  private leaveTrackingIfActive(data: Json) {
    const current = this.state;
    if (!(current instanceof OrdersLoaded) || current.currentOrder == null) return;
    const socket = this.ref.read(socketServiceProvider);
    const rawId = data['orderId'] ?? data['_id'] ?? data['id'];
    const orderId = rawId == null ? null : String(rawId);
    if (orderId == null) {
      socket.leaveTracking(current.currentOrder.id);
      return;
    }
    if (current.activeOrders.some((o) => o.id === orderId)) {
      socket.leaveTracking(orderId);
    }
  }

  /**
   * Puts the server's list of open trips into state.
   *
   * The trip on screen stays on screen while it is still open. When it has
   * finished the next open trip takes its place, instead of the screen
   * dropping to "no trip" while the rider still carries other orders.
   * Live-location tracking is joined for trips that appeared and left for
   * trips that are gone.
   */
  private async applyActive(fresh: DeliveryOrder[]): Promise<void> {
    const prev = this.state;
    const previousById = new Map<string, DeliveryOrder>();
    if (prev instanceof OrdersLoaded) {
      for (const o of prev.activeOrders) previousById.set(o.id, o);
      const shown = prev.currentOrder;
      if (shown != null) previousById.set(shown.id, shown);
    }
    const hydrated = await Promise.all(fresh.map((o) => this.hydrateOtpState(previousById.get(o.id), o)));

    // Read again: the rider may have switched trips while this was in flight.
    const latest = this.state;
    const shownId = latest instanceof OrdersLoaded ? latest.currentOrder?.id ?? null : null;
    let shown: DeliveryOrder | null = null;
    for (const o of hydrated) {
      if (o.id === shownId) shown = o;
    }
    if (shown == null && hydrated.length > 0) shown = hydrated[0];

    const socket = this.ref.read(socketServiceProvider);
    const before = latest instanceof OrdersLoaded ? new Set(latest.activeOrders.map((o) => o.id)) : new Set<string>();
    const after = new Set(hydrated.map((o) => o.id));
    for (const id of after) {
      if (!before.has(id)) socket.joinTracking(id);
    }
    for (const id of before) {
      if (!after.has(id)) socket.leaveTracking(id);
    }

    this.state = new OrdersLoaded({
      availableOrders: latest instanceof OrdersLoaded ? latest.availableOrders : [],
      currentOrder: shown,
      activeOrders: hydrated,
    });
  }

  private openTrip(loaded: OrdersLoaded, orderId: string): DeliveryOrder | null {
    for (const order of loaded.activeOrders) {
      if (order.id === orderId) return order;
    }
    return null;
  }

  /** Shows orderId on the trip screen. Ignored unless it is one of the rider's open trips. */
  showOrder(orderId: string) {
    const current = this.state;
    if (!(current instanceof OrdersLoaded)) return;
    const order = this.openTrip(current, orderId);
    if (order == null || order.id === current.currentOrder?.id) return;
    this.state = current.copyWith({ currentOrder: () => order });
  }

  startPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    void this.refreshAll();
    this.pollTimer = setInterval(() => void this.refreshAll(), 15000);
  }

  stopPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  /**
   * While offline only the trip in hand is refreshed. No offers come in, but
   * an accepted trip stays the rider's whether they are online or not, and its
   * status must keep updating.
   */
  startTripPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    void this.refreshCurrent();
    this.pollTimer = setInterval(() => {
      const current = this.state;
      if (current instanceof OrdersLoaded && current.currentOrder != null) {
        void this.refreshCurrent();
      }
    }, 15000);
  }

  async refreshAll(): Promise<void> {
    if (this.state instanceof OrdersInitial) this.state = new OrdersLoading();
    const activeResult = await this.repository.getActiveOrders();
    const active = activeResult.when<DeliveryOrder[] | null>({
      success: (orders) => orders,
      failure: () => null,
    });

    // A failed call is not "no trip". Treating it as one let the available
    // list that followed set currentOrder to null, and the trip screen
    // vanished mid-delivery on a flaky connection.
    if (active == null) {
      const prev = this.state;
      if (prev instanceof OrdersLoaded && prev.currentOrder != null) return;
    }

    if (active != null && active.length > 0) {
      await this.applyActive(active);
      return;
    }

    // The server says no trip is open: stop sharing location for any we had.
    const stale = this.state;
    if (active != null && stale instanceof OrdersLoaded && stale.activeOrders.length > 0) {
      await this.applyActive([]);
    }

    const availableResult = await this.repository.getAvailableOrders();
    availableResult.when({
      success: (orders) => {
        this.state = new OrdersLoaded({ availableOrders: orders, currentOrder: null });
      },
      failure: (error) => {
        if (!(this.state instanceof OrdersLoaded)) this.state = new OrdersError(error.message);
      },
    });
  }

  async refreshAvailable(): Promise<void> {
    if (!this.ref.read(availabilityControllerProvider)) return;
    const prev = this.state;
    if (prev instanceof OrdersLoaded && prev.hasActiveOrder) return;
    const result = await this.repository.getAvailableOrders();
    result.when({
      success: (orders) => {
        // A trip accepted while this was in flight must not be wiped out.
        const latest = this.state;
        this.state =
          latest instanceof OrdersLoaded && latest.hasActiveOrder
            ? latest.copyWith({ availableOrders: orders })
            : new OrdersLoaded({ availableOrders: orders, currentOrder: null });
      },
      failure: () => {},
    });
  }

  /**
   * Reloads every open trip (`GET /orders/active`). Kept under its old name:
   * it is what every "the trip may have changed" trigger calls.
   */
  async refreshCurrent(): Promise<void> {
    const result = await this.repository.getActiveOrders();
    await result.when<Promise<void>>({
      success: (orders) => this.applyActive(orders),
      failure: async () => {},
    });
  }

  /**
   * Accepts an offer. With trips already open the new one joins
   * OrdersLoaded.activeOrders and the trip on screen stays as it was; with
   * none it becomes the trip on screen.
   */
  async acceptOrder(orderId: string): Promise<OrderResult> {
    const result = await this.repository.accept(orderId);
    result.when({
      success: (order) => {
        const prev = this.state;
        const prevActive = prev instanceof OrdersLoaded ? prev.activeOrders : [];
        const shown = prev instanceof OrdersLoaded ? prev.currentOrder : null;
        this.state = new OrdersLoaded({
          availableOrders: [],
          currentOrder: shown == null || shown.id === order.id ? order : shown,
          activeOrders: [...prevActive.filter((o) => o.id !== order.id), order],
        });
        // Start live location sharing for this order (requirement: after accept).
        this.ref.read(socketServiceProvider).joinTracking(order.id);
        // The accept response is one order; the server's list is the truth
        // for all of them.
        void this.refreshCurrent();
      },
      failure: () => {},
    });
    return result;
  }

  async rejectOrder(orderId: string): Promise<OrderResult> {
    const result = await this.repository.reject(orderId);
    result.when({ success: () => void this.refreshAvailable(), failure: () => {} });
    return result;
  }

  reachedPickup(orderId: string, at?: LiveAt | null): Promise<OrderResult> {
    return this.mutateCurrent(() => this.repository.reachedPickup(orderId, at));
  }

  confirmPickup(orderId: string, { billImageUrl }: { billImageUrl?: string | null } = {}): Promise<OrderResult> {
    return this.mutateCurrent(() => this.repository.confirmPickup(orderId, { billImageUrl }));
  }

  reachedDrop(orderId: string, at?: LiveAt | null): Promise<OrderResult> {
    return this.mutateCurrent(() => this.repository.reachedDrop(orderId, at));
  }

  verifyDropOtp(orderId: string, otp: string): Promise<OrderResult> {
    return this.mutateCurrent(() => this.repository.verifyDropOtp(orderId, otp));
  }

  async completeOrder(orderId: string): Promise<OrderResult> {
    const before = this.state;
    const previousOrder = before instanceof OrdersLoaded ? this.openTrip(before, orderId) ?? before.currentOrder : null;
    const result = await this.repository.complete(orderId);
    result.when({
      success: () => {
        // Stop live location sharing for this order (requirement: after delivered).
        this.ref.read(socketServiceProvider).leaveTracking(orderId);
        // Any other open trip stays; the one on screen moves to the next.
        const latest = this.state;
        const remaining = latest instanceof OrdersLoaded ? latest.activeOrders.filter((o) => o.id !== orderId) : [];
        const shownId = latest instanceof OrdersLoaded ? latest.currentOrder?.id ?? null : null;
        let next: DeliveryOrder | null = null;
        for (const o of remaining) {
          if (o.id === shownId) next = o;
        }
        if (next == null && remaining.length > 0) next = remaining[0];
        this.state = new OrdersLoaded({
          availableOrders: [],
          currentOrder: next,
          activeOrders: remaining,
        });
        if (remaining.length === 0) {
          void this.refreshAvailable();
        } else {
          void this.refreshCurrent();
        }
        // The server re-checks incentive targets on every delivery, so the
        // offer may have just moved — or reached "awaiting approval".
        void this.ref.read(earningAddonsProvider.notifier).refresh();
        if (previousOrder != null && previousOrder.id === orderId) {
          this.ref.read(pendingCustomerRatingControllerProvider.notifier).show(previousOrder);
        }
      },
      failure: () => {},
    });
    return result;
  }

  private async mutateCurrent(action: () => Promise<OrderResult>): Promise<OrderResult> {
    const result = await action();
    result.when({
      success: (fresh) => {
        const prev = this.state;
        const prevActive = prev instanceof OrdersLoaded ? prev.activeOrders : [];
        const shown = prev instanceof OrdersLoaded ? prev.currentOrder : null;
        // Status responses carry the restaurant as a bare id, which parsed to
        // an empty store: the pickup screen then read "Pickup store / Address
        // not provided". Keep the restaurant we already had.
        const before = prevActive.find((o) => o.id === fresh.id) ?? (shown?.id === fresh.id ? shown : null);
        const order =
          fresh.store.name.length === 0 && before != null && before.store.name.length > 0 ? fresh.withStore(before.store) : fresh;
        const known = prevActive.some((o) => o.id === order.id);
        this.state = new OrdersLoaded({
          availableOrders: prev instanceof OrdersLoaded ? prev.availableOrders : [],
          // The rider may have switched trips while the call was in flight;
          // the updated order replaces its own entry, not the one on screen.
          currentOrder: shown == null || shown.id === order.id ? order : shown,
          activeOrders: known ? prevActive.map((o) => (o.id === order.id ? order : o)) : [...prevActive, order],
        });
      },
      failure: () => {},
    });
    return result;
  }
}

export const ordersControllerProvider = NotifierProvider<OrdersController, OrdersState>(() => new OrdersController());
