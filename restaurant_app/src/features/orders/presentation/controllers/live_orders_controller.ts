import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import { AsyncData, AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import { socketServiceProvider, orderCancelledBusProvider } from '../../../../core/services/socket_service';
import { orderRepositoryProvider } from '../../data/order_repository';
import { OrderModel } from '../../domain/order_model';
import { NewOrderAlert } from '../../../../core/services/new_order_alert';
import { audioServiceProvider } from '../../../../core/services/audio_service';
import { LocalNotificationService } from '../../../../core/services/local_notification_service';
import { NewOrderOverlayBridge } from '../../../../core/services/new_order_overlay_bridge';
import { incomingOrderHandoffProvider } from './incoming_order_handoff';

/// Backs the main Orders tab: one list of current orders, bucketed
/// client-side into the 7 status tabs (see [OrderModel.restaurantBucket]),
/// kept fresh by the `new_order` / `order_status_update` socket events.
///
/// Socket.IO never replays events missed while disconnected (app
/// backgrounded, brief network drop, etc.), so a status change like a
/// cancellation during that window would otherwise sit stale until a manual
/// pull-to-refresh — also refresh on reconnect and on app resume to close
/// that gap.
export class LiveOrdersController extends AsyncNotifier<OrderModel[]> {
  private socketWired = false;
  private lifecycleListener: NativeEventSubscription | null = null;

  /// Keeps live orders moving while the app stays open.
  ///
  /// The list refreshed only on socket events and on resume, so with the socket
  /// down — as it often is — an order a rider had picked up still read
  /// "Accepted" until someone pulled to refresh. Polls only while an order is
  /// still in progress, so an idle kitchen makes no requests.
  private poll: ReturnType<typeof setInterval> | null = null;
  private static readonly pollEvery = 15000;
  /// With nothing in progress, every 4th tick: a new order must still show up
  /// when both the socket and the push fail.
  private idleTicks = 0;

  async build(): Promise<OrderModel[]> {
    await this.wireSocket();
    if (this.lifecycleListener == null) {
      // AppLifecycleListener(onResume): fires on a return to the foreground.
      let last: AppStateStatus = AppState.currentState;
      this.lifecycleListener = AppState.addEventListener('change', (next) => {
        if (next === 'active' && last !== 'active') {
          void this.refresh({ askAgain: true });
        }
        last = next;
      });
    }
    this.poll ??= setInterval(() => void this.pollIfActive(), LiveOrdersController.pollEvery);
    this.ref.onDispose(() => {
      this.lifecycleListener?.remove();
      this.lifecycleListener = null;
      if (this.poll) clearInterval(this.poll);
      this.poll = null;
    });
    const orders = await this.ref.read(orderRepositoryProvider).listCurrent();
    setTimeout(() => this.alertPending(orders, { askAgain: true }), 0);
    return orders;
  }

  /**
   * An order still waiting for the restaurant's answer rings and opens its
   * dialog when the app is opened or brought back — the push that should have
   * announced it may never have arrived (app closed, FCM delayed), and a
   * silent row in the list is easy to miss. Every waiting order is asked
   * about, one after the other. A background refresh asks only about orders
   * not shown yet; the handoff skips those already answered or showing.
   */
  private alertPending(orders: OrderModel[], { askAgain = false }: { askAgain?: boolean } = {}): void {
    if (AppState.currentState !== 'active') return;
    const handoff = this.ref.read(incomingOrderHandoffProvider.notifier);
    for (const waiting of orders) {
      if (waiting.orderStatus !== 'created') continue;
      if (!askAgain && handoff.hasRaised(waiting.id)) continue;
      console.log(`[NEW_ORDER] ${waiting.id} awaiting acceptance — raising its dialog`);
      void handoff.showById(waiting.id, { fromLiveEvent: true });
    }
  }

  private static readonly finished = new Set(['delivered', 'completed']);

  private async pollIfActive(): Promise<void> {
    const orders = this.state.value;
    const inProgress = (orders ?? []).some((o) => !o.isCancelled && !LiveOrdersController.finished.has(o.orderStatus));
    if (!inProgress) {
      if (AppState.currentState !== 'active' || this.idleTicks++ % 4 !== 3) return;
    }
    try {
      const fresh = await this.ref.read(orderRepositoryProvider).listCurrent();
      this.state = new AsyncData(fresh);
      this.alertPending(fresh);
    } catch {
      // A failed background poll keeps the last good list on screen rather
      // than replacing the whole Orders tab with an error.
    }
  }

  private async wireSocket(): Promise<void> {
    if (this.socketWired) return;
    this.socketWired = true;
    const socket = this.ref.read(socketServiceProvider);
    await socket.connect();
    socket.on('new_order', (data: any) => {
      console.log(`[NEW_ORDER] socket new_order for ${NewOrderAlert.orderIdFrom(data ?? {})}`);
      void this.refresh();
      if (data != null && typeof data === 'object' && !Array.isArray(data)) {
        const order: Record<string, any> = { ...data };
        // The socket used to only refresh the list, so whenever the push did
        // not arrive (throttled, no Play Services, token not registered yet) an
        // order landed with no sound and no dialog. It now rings and opens the
        // order too — deduped against the push, so one order is one alert.
        void NewOrderAlert.ringForSocketOrder(order);
        const orderId = NewOrderAlert.orderIdFrom(order);
        if (orderId != null) {
          void this.ref.read(incomingOrderHandoffProvider.notifier).showById(orderId, { fromLiveEvent: true });
        }
      }
    });
    socket.on('order_status_update', (data: any) => {
      void this.refresh();
      const map: Record<string, any> =
        data != null && typeof data === 'object' && !Array.isArray(data) ? { ...data } : {};
      const status = (map['orderStatus'] ?? map['status'])?.toString() ?? '';
      // Always `cancelled_by_user` / `_by_restaurant` / `_by_admin`, never a
      // bare "cancelled".
      if (status.includes('cancel')) {
        this.ref.read(orderCancelledBusProvider).add(map);
      }
    });
    // The backend emits only `new_order`, `order_status_update` and
    // `order_deleted` to the restaurant room (cancellations arrive as an
    // `order_status_update` with a `cancelled_by_*` status).
    socket.on('order_deleted', () => void this.refresh());
    socket.on('connect', () => void this.refresh());
    this.ref.onDispose(() => {
      socket.off('new_order');
      socket.off('order_status_update');
      socket.off('order_deleted');
      socket.off('connect');
    });
  }

  async refresh({ askAgain = false }: { askAgain?: boolean } = {}): Promise<void> {
    this.state = await AsyncValue.guard(() => this.ref.read(orderRepositoryProvider).listCurrent());
    this.alertPending(this.state.value ?? [], { askAgain });
  }

  async updateStatus(
    orderId: string,
    orderStatus: string,
    { note, packingMinutes }: { note?: string | null; packingMinutes?: number | null } = {},
  ): Promise<void> {
    await this.ref.read(orderRepositoryProvider).updateStatus(orderId, orderStatus, { note, packingMinutes });
    // "Accept & Prepare": one tap accepts and starts the kitchen, so the only
    // step left on the card is Ready for Pickup. Best effort: an accepted order
    // can still go straight to ready on the server.
    if (orderStatus === 'confirmed') {
      await this.ref.read(orderRepositoryProvider).updateStatus(orderId, 'preparing').catch(() => {});
    }
    // Answered: nothing may keep ringing for it, whichever screen answered.
    // A dialog's own ring otherwise ran on until its poll saw the new status.
    if (orderStatus === 'confirmed' || orderStatus.startsWith('cancelled')) {
      void this.ref.read(audioServiceProvider).stopNewOrderRing();
      void NewOrderOverlayBridge.dismiss();
      void LocalNotificationService.instance.cancelForOrder(orderId);
    }
    await this.refresh();
  }

  async resendNotification(orderId: string): Promise<void> {
    await this.ref.read(orderRepositoryProvider).resendNotification(orderId);
  }
}

export const liveOrdersControllerProvider = AsyncNotifierProvider<LiveOrdersController, OrderModel[]>(
  () => new LiveOrdersController(),
);
