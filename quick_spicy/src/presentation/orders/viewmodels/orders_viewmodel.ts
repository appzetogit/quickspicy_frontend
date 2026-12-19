import { FutureProvider, Notifier, NotifierProvider, type StreamSubscription } from '../../../core/state/riverpod';
import { Failure } from '../../../core/error/failures';
import type { OrderModel } from '../../../data/models/order_model';
import { orderRemoteDataSourceProvider } from '../../../di/order_providers';
import { orderSocketEventsProvider, socketServiceProvider } from '../../../di/socket_providers';
import { walletViewModelProvider } from '../../wallet/viewmodels/wallet_viewmodel';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';

function orderLog(message: string) {
  if (__DEV__) console.log(`[ORDER] ${message}`);
}

/** Paginated order history and backend count tracking. */
export class OrdersState {
  readonly orders: OrderModel[];
  readonly isLoading: boolean;
  readonly isLoadingMore: boolean;
  readonly error: string | null;
  readonly page: number;
  readonly totalPages: number;
  readonly totalOrders: number;
  readonly serverActiveCount: number | null;
  readonly serverPastCount: number | null;

  constructor(
    p: {
      orders?: OrderModel[];
      isLoading?: boolean;
      isLoadingMore?: boolean;
      error?: string | null;
      page?: number;
      totalPages?: number;
      totalOrders?: number;
      serverActiveCount?: number | null;
      serverPastCount?: number | null;
    } = {},
  ) {
    this.orders = p.orders ?? [];
    this.isLoading = p.isLoading ?? false;
    this.isLoadingMore = p.isLoadingMore ?? false;
    this.error = p.error ?? null;
    this.page = p.page ?? 1;
    this.totalPages = p.totalPages ?? 1;
    this.totalOrders = p.totalOrders ?? 0;
    this.serverActiveCount = p.serverActiveCount ?? null;
    this.serverPastCount = p.serverPastCount ?? null;
  }

  get hasMore(): boolean {
    return this.page < this.totalPages;
  }
  get isEmpty(): boolean {
    return this.orders.length === 0 && !this.isLoading && this.error == null;
  }

  get active(): OrderModel[] {
    return this.orders.filter((o) => o.isActive);
  }
  get past(): OrderModel[] {
    return this.orders.filter((o) => !o.isActive);
  }

  get activeCount(): number {
    return this.serverActiveCount ?? this.active.length;
  }
  get pastCount(): number {
    return this.serverPastCount ?? this.past.length;
  }

  // ── Summary counts used by the Profile "My Orders" card ──────────────────
  /** Orders that are still in progress (active / upcoming). */
  get upcomingCount(): number {
    return this.activeCount;
  }

  /** Orders successfully delivered. */
  get completedCount(): number {
    return this.orders.filter((o) => o.isDelivered).length;
  }

  /** Cancelled orders (by user, restaurant, or admin). */
  get cancelledCount(): number {
    return this.orders.filter((o) => o.isCancelled).length;
  }

  /** Orders that have a completed or pending refund. */
  get refundedCount(): number {
    return this.orders.filter((o) => o.hasRefund).length;
  }

  copyWith(p: {
    orders?: OrderModel[];
    isLoading?: boolean;
    isLoadingMore?: boolean;
    error?: string | null;
    page?: number;
    totalPages?: number;
    totalOrders?: number;
    serverActiveCount?: number | null;
    serverPastCount?: number | null;
    clearError?: boolean;
  }): OrdersState {
    return new OrdersState({
      orders: p.orders ?? this.orders,
      isLoading: p.isLoading ?? this.isLoading,
      isLoadingMore: p.isLoadingMore ?? this.isLoadingMore,
      error: p.clearError ? null : (p.error ?? this.error),
      page: p.page ?? this.page,
      totalPages: p.totalPages ?? this.totalPages,
      totalOrders: p.totalOrders ?? this.totalOrders,
      serverActiveCount: p.serverActiveCount ?? this.serverActiveCount,
      serverPastCount: p.serverPastCount ?? this.serverPastCount,
    });
  }
}

export class OrdersViewModel extends Notifier<OrdersState> {
  private socketSub: StreamSubscription | null = null;

  build(): OrdersState {
    this.ref.onDispose(() => {
      this.socketSub?.cancel();
    });

    // Orders are per-account: reload on login, clear on logout.
    this.ref.listen(authViewModelProvider, (previous, next) => {
      if (previous?.value?.id === next.value?.id) return;
      if (next.value == null) {
        this.state = new OrdersState();
      } else {
        void this.refresh();
      }
    });

    // Real-time socket events for status changes (placed, accepted, delivered, cancelled, etc.)
    this.socketSub ??= this.ref.read(socketServiceProvider).orderEvents.listen((message: any) => {
      orderLog(`Socket order event received: ${message.event} -> refreshing order list`);
      void this.refresh({ isRefresh: true });
    });

    if (this.ref.read(authViewModelProvider).value != null) {
      queueMicrotask(() => void this.refresh());
    } else {
      orderLog('build() — no user yet, waiting for auth listener');
    }
    return new OrdersState({ isLoading: true });
  }

  async refresh({ isRefresh = false }: { isRefresh?: boolean } = {}): Promise<void> {
    if (!isRefresh) {
      this.state = this.state.copyWith({ isLoading: true, clearError: true });
    } else {
      this.state = this.state.copyWith({ clearError: true });
    }
    try {
      // QA #234: the last copy of the list paints at once instead of a
      // skeleton while the server answers.
      const result = await this.ref.read(orderRemoteDataSourceProvider).getOrderModels({
        page: 1,
        limit: 50,
        onCache: (orders) => {
          if (this.state.orders.length === 0 && orders.length > 0) {
            this.state = this.state.copyWith({ orders, isLoading: false });
          }
        },
      });
      this.state = new OrdersState({
        orders: result.orders,
        totalPages: result.totalPages,
        totalOrders: result.totalOrders,
        serverActiveCount: result.activeCount,
        serverPastCount: result.pastCount,
        page: 1,
        isLoading: false,
      });
      orderLog(`Active Orders Count: ${this.state.activeCount}`);
      orderLog(`Past Orders Count: ${this.state.pastCount}`);
    } catch (e) {
      if (e instanceof Failure) {
        orderLog(`Refresh failed: ${e.message}`);
        this.state = this.state.copyWith({ isLoading: false, error: e.message });
      } else {
        orderLog(`Refresh failed (unexpected): ${e}`);
        this.state = this.state.copyWith({ isLoading: false, error: 'Could not load your orders.' });
      }
    }
  }

  /** Infinite scroll. Ignores re-entrant calls and no-ops at the last page. */
  async loadMore(): Promise<void> {
    if (this.state.isLoadingMore || !this.state.hasMore) return;
    this.state = this.state.copyWith({ isLoadingMore: true, clearError: true });
    const next = this.state.page + 1;
    try {
      const result = await this.ref.read(orderRemoteDataSourceProvider).getOrderModels({ page: next, limit: 50 });
      // A new order shifts the pages, so the next one can repeat a row.
      const have = new Set(this.state.orders.map((o) => o.id));
      this.state = this.state.copyWith({
        orders: [...this.state.orders, ...result.orders.filter((o) => !have.has(o.id))],
        page: next,
        totalPages: result.totalPages,
        isLoadingMore: false,
      });
    } catch (e) {
      if (e instanceof Failure) {
        this.state = this.state.copyWith({ isLoadingMore: false, error: e.message });
      } else {
        this.state = this.state.copyWith({ isLoadingMore: false, error: 'Could not load more orders.' });
      }
    }
  }

  /**
   * Cancels, then refreshes so the resulting `cancelledBy` / reason come from
   * the server rather than being guessed locally.
   */
  async cancelOrder(orderId: string, { reason }: { reason?: string | null } = {}): Promise<string | null> {
    try {
      await this.ref.read(orderRemoteDataSourceProvider).cancelOrder(orderId, { reason });
      await this.refresh();
      // A paid order's wallet refund lands right away; the profile shows the balance.
      void this.ref.read(walletViewModelProvider.notifier).refresh();
      return null;
    } catch (e) {
      if (e instanceof Failure) return e.message;
      return 'Could not cancel this order.';
    }
  }

  /**
   * Submits, then refreshes so the card reflects the server's stored ratings
   * rather than an optimistic guess (the ratings endpoint doesn't echo the
   * updated order back).
   * Either side may be rated on its own — the partner from the delivered
   * screen, the restaurant from order history. The server takes them
   * independently and guards each against a second submission.
   */
  async submitRating(
    orderId: string,
    {
      restaurantRating,
      deliveryPartnerRating,
      restaurantComment,
      deliveryPartnerComment,
      itemRatings,
    }: {
      restaurantRating?: number | null;
      deliveryPartnerRating?: number | null;
      restaurantComment?: string | null;
      deliveryPartnerComment?: string | null;
      itemRatings?: Record<string, any>[] | null;
    } = {},
  ): Promise<string | null> {
    try {
      await this.ref.read(orderRemoteDataSourceProvider).rateOrder({
        orderId,
        restaurantRating: restaurantRating ?? undefined,
        deliveryPartnerRating: deliveryPartnerRating ?? undefined,
        restaurantComment: restaurantComment ?? undefined,
        deliveryPartnerComment: deliveryPartnerComment ?? undefined,
        itemRatings: itemRatings ?? undefined,
      });
      await this.refresh();
      return null;
    } catch (e) {
      if (e instanceof Failure) return e.message;
      return 'Could not submit your rating.';
    }
  }
}

export const ordersViewModelProvider = NotifierProvider<OrdersViewModel, OrdersState>(() => new OrdersViewModel());

/**
 * A single order, kept current while it is still live.
 *
 * This was fetched once and never again, so a screen showing it froze on
 * whatever the status was when it opened. Two ways back to the truth: the
 * socket's push for this order refetches at once, and because that socket is
 * often down, a live order also refetches itself every [liveOrderRefresh].
 * Delivered and cancelled orders are final and are fetched once.
 */
const liveOrderRefresh = 10000;

export const orderDetailProvider = FutureProvider.autoDispose.family<OrderModel, string>(async (ref, orderId) => {
  ref.listen(orderSocketEventsProvider, (_prev, next) => {
    if (next.value?.orderId === orderId) ref.invalidateSelf();
  });

  const order = await ref.watch(orderRemoteDataSourceProvider).getOrderModel(orderId);

  if (!order.isDelivered && !order.isCancelled && ref.mounted) {
    const timer = setTimeout(() => ref.invalidateSelf(), liveOrderRefresh);
    ref.onDispose(() => clearTimeout(timer));
  }
  return order;
});
