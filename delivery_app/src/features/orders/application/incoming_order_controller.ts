import { AppState } from 'react-native';
import { Notifier, NotifierProvider, type StreamSubscription } from '../../../core/state/riverpod';
import type { AppError, Result } from '../../../core/error/result';
import { fcmServiceProvider, dismissIncomingOrderAlert } from '../../../core/services/fcm_service';
import { NewOrderOverlayBridge } from '../../../core/services/new_order_overlay_bridge';
import { socketServiceProvider, offerLog } from '../../../core/services/socket_service';
import { showSnackBar } from '../../../ui/overlay';
import { DeliveryOrder } from '../data/models/delivery_order';
import { ordersRepositoryProvider } from '../data/orders_repository';
import { ordersControllerProvider } from './orders_controller';
import { OrdersLoaded, type OrdersState } from './orders_state';

type Json = Record<string, any>;

/**
 * Single source of truth for the full-screen incoming-order alert.
 * `null` means no active alert; non-null means "show it now" — regardless of
 * whether the order arrived via Socket.IO (app open) or FCM (app
 * backgrounded/foregrounded), both transports funnel into this state.
 */
export class IncomingOrderController extends Notifier<DeliveryOrder | null> {
  private socketSub: StreamSubscription | null = null;
  private fcmReceivedSub: StreamSubscription | null = null;
  private fcmTapSub: StreamSubscription | null = null;
  private orderClaimedSub: StreamSubscription | null = null;
  private orderDeassignedSub: StreamSubscription | null = null;
  private orderStatusSub: StreamSubscription | null = null;

  // When each order was last resolved here (accepted, declined, expired or
  // withdrawn), and which offers were answered. The server offers an order to
  // one rider at a time, and may come back to this rider in a later round with
  // a NEW offer for the same order -- that one must show. Keying on the order
  // id alone dropped it for the rest of the session.
  private readonly resolvedAt = new Map<string, Date>();
  private readonly resolvedOfferIds = new Set<string>();

  // Orders in the rider's current trips. An offer for one of them is never
  // shown again, whatever its offer id; the native side is told as well.
  private readonly activeIds = new Set<string>();

  /** When the server made order's offer: its deadline minus its window. Null when the payload doesn't carry both. */
  private offerIssuedAt(order: DeliveryOrder): Date | null {
    const deadline = order.acceptanceDeadlineAt;
    const window = order.acceptTimeoutSeconds;
    if (deadline == null || window == null || window <= 0) return null;
    return new Date(deadline.getTime() - window * 1000);
  }

  /**
   * Whether order is an offer already dealt with here.
   *
   * The same offer arrives over two transports, and a withdrawal can beat the
   * offer it withdraws (FCM makes no ordering guarantee). A newer offer for an
   * order resolved earlier is not answered yet: it was made after that.
   */
  private alreadyAnswered(order: DeliveryOrder): boolean {
    const offerId = order.offerId;
    if (offerId != null && this.resolvedOfferIds.has(offerId)) return true;
    const resolvedAt = this.resolvedAt.get(order.id);
    if (resolvedAt == null) return false;
    // No offer id (an older server, or a payload without one): the order id is
    // all there is to go on.
    if (offerId == null) return true;
    const issuedAt = this.offerIssuedAt(order);
    return issuedAt == null || !(issuedAt.getTime() > resolvedAt.getTime());
  }

  private isActiveTrip(orderId: string): boolean {
    const orders = this.ref.read(ordersControllerProvider);
    return orders instanceof OrdersLoaded && orders.activeOrders.some((o) => o.id === orderId);
  }

  build(): DeliveryOrder | null {
    const socket = this.ref.read(socketServiceProvider);
    this.socketSub = socket.onNewOrderAvailable.listen((d: Json) => this.onRealtimePayload(d));
    this.orderClaimedSub = socket.onOrderClaimed.listen((d: Json) => this.autoDismissIfMatch(d));
    this.orderDeassignedSub = socket.onOrderDeassigned.listen((d: Json) => {
      // Taken off the trip: a later offer for it may ring again (in the app;
      // the native card keeps its own record).
      this.activeIds.delete(String(d['orderMongoId'] ?? d['orderId'] ?? d['_id'] ?? ''));
      this.autoDismissIfMatch(d);
    });
    // A customer cancelling arrives as a status update, not as a claim — so
    // without this the alert kept ringing for an order that no longer existed.
    this.orderStatusSub = socket.onOrderStatusUpdate.listen((data: Json) => {
      const raw = data['orderStatus'] ?? data['status'];
      const status = raw == null ? '' : String(raw);
      // The backend never sends a bare "cancelled" — it is always
      // `cancelled_by_user`, `_by_restaurant` or `_by_admin`.
      if (status.includes('cancel')) this.withdraw(data);
    });

    // Third transport: the 15 s poll of /orders/available (DELIVERY_API_SPEC §11
    // "the modal must not depend on the socket alone"). The list only holds
    // offers made to THIS rider; a live one with no popup up means the socket
    // event and the push were both lost — raise it from here.
    this.ref.listen(ordersControllerProvider, (_prev: OrdersState | undefined, next: OrdersState) => {
      if (!(next instanceof OrdersLoaded)) return;
      for (const o of next.activeOrders) {
        if (this.activeIds.has(o.id)) continue;
        this.activeIds.add(o.id);
        void NewOrderOverlayBridge.markAccepted(o.id);
        void dismissIncomingOrderAlert(o.id);
        if (this.state?.id === o.id) this.state = null;
      }
      if (this.state != null) return;
      const now = Date.now();
      const live = next.availableOrders.find(
        (o) => o.offerId != null && o.acceptanceDeadlineAt != null && o.acceptanceDeadlineAt.getTime() > now + 2000,
      );
      if (live != null && !this.alreadyAnswered(live)) {
        offerLog(`offer ${live.id} found by polling — raising the popup`);
        this.show(live);
      }
    });

    const fcm = this.ref.read(fcmServiceProvider);
    this.fcmReceivedSub = fcm.onNotificationReceived.listen((d: Json) => this.onRealtimePayload(d));
    this.fcmTapSub = fcm.onNotificationTap.listen((d: Json) => this.onRealtimePayload(d));

    this.ref.onDispose(() => {
      this.socketSub?.cancel();
      this.fcmReceivedSub?.cancel();
      this.fcmTapSub?.cancel();
      this.orderClaimedSub?.cancel();
      this.orderDeassignedSub?.cancel();
      this.orderStatusSub?.cancel();
    });

    return null;
  }

  private onRealtimePayload(data: Json) {
    // FCM data always tags {type: 'new_order'}; non-order push types (e.g.
    // referral_bonus) must be ignored here. Socket order events carry no
    // 'type' field, so absence of the key means "treat as an order".
    // Another rider got there first. Arrives here rather than on the socket
    // stream when the app was backgrounded at the moment of the claim.
    if (data['type'] === 'order_taken') {
      this.withdraw(data);
      return;
    }
    if (data['type'] != null && data['type'] !== 'new_order') return;
    this.show(DeliveryOrder.fromRealtimePayload(data));
  }

  private withdraw(data: Json) {
    const raw = data['orderMongoId'] ?? data['orderId'] ?? data['_id'] ?? data['id'];
    const orderId = raw == null ? null : String(raw);
    if (orderId == null || orderId.length === 0) return;

    // Recorded even when the alert is not currently up. The withdrawal can beat
    // the offer here — FCM makes no ordering guarantee and a queued push is
    // delivered on reconnect — and without this the alert would be raised for
    // an order that is already gone.
    this.resolve(orderId, { offerId: this.state?.id === orderId ? this.state?.offerId ?? null : null });
    if (this.state?.id === orderId) this.state = null;
  }

  /**
   * Marks orderId finished with, wherever it is showing.
   *
   * Every way an offer ends funnels through here — accept, decline, expiry,
   * and withdrawal — because the alert can be up in three places at once: this
   * in-app card, the overlay bubble, and the tray/full-screen notification the
   * background handler posted. It is posted `ongoing`, so the partner could
   * not even swipe it away.
   */
  private resolve(orderId: string, { offerId }: { offerId?: string | null } = {}) {
    offerLog(`resolved ${orderId} (offer ${offerId ?? '-'})`);
    this.resolvedAt.set(orderId, new Date());
    if (offerId != null) this.resolvedOfferIds.add(offerId);
    void dismissIncomingOrderAlert(orderId);
  }

  private autoDismissIfMatch(data: Json) {
    this.withdraw(data);
  }

  /**
   * Raises the alert, unless this order is already on screen or already
   * resolved.
   *
   * The guard lives here rather than in the transport handler because there
   * are three ways in — Socket.IO, FCM, and the overlay payload the app
   * consumes on resume.
   */
  show(order: DeliveryOrder) {
    // Each rejection says which one it was. "The push arrived and no alert
    // appeared" has four different causes and they are not distinguishable
    // from the outside.
    if (order.id.length === 0) {
      offerLog('DROPPED: payload carried no order id');
      return;
    }
    if (this.activeIds.has(order.id) || this.isActiveTrip(order.id)) {
      offerLog(`DROPPED ${order.id}: already in the rider's trips`);
      void dismissIncomingOrderAlert(order.id);
      return;
    }
    if (this.alreadyAnswered(order)) {
      offerLog(`DROPPED ${order.id}: offer ${order.offerId ?? '-'} already answered`);
      return;
    }
    if (this.state?.id === order.id) {
      // A new offer for the order on screen (a later round) restarts it with
      // the fresh deadline; a duplicate of the same offer changes nothing.
      if (order.offerId != null && order.offerId !== this.state?.offerId) {
        offerLog(`RENEWED ${order.id}: new offer ${order.offerId}`);
        this.state = order;
        return;
      }
      offerLog(`DROPPED ${order.id}: already on screen`);
      return;
    }
    offerLog(`SHOWING ${order.id} — ${order.orderCode} earning=${order.riderEarning} items=${order.items.length}`);
    // The in-app card takes over only when the app is in front. In the
    // background it cannot be seen, so the native card stays up; opening the
    // app dismisses it natively (OnActivityEntersForeground) and this card
    // shows the same offer.
    if (AppState.currentState === 'active') void NewOrderOverlayBridge.dismiss();
    this.state = order;
    void this.refreshFromBackend(order.id);
  }

  /**
   * Replaces the push-derived order with the backend's current version.
   *
   * The push is a snapshot taken when the offer was made — good enough to draw
   * the card immediately, but it cannot know that the order was claimed,
   * cancelled or expired since. So the card goes up straight away and this
   * corrects it: richer detail on success, and the alert withdrawn entirely if
   * the offer is already gone.
   */
  private async refreshFromBackend(orderId: string): Promise<void> {
    const result = await this.ref.read(ordersRepositoryProvider).getOrderDetails(orderId);
    if (this.state?.id !== orderId) return; // Resolved or replaced while in flight.

    result.when({
      success: (fresh) => {
        const gone = new Set(['cancelled', 'canceled', 'delivered', 'completed']);
        const claimed = fresh.orderStatus.length > 0 && gone.has(fresh.orderStatus.toLowerCase());
        if (claimed) {
          offerLog(`WITHDRAWN ${orderId}: backend says ${fresh.orderStatus}`);
          this.resolve(orderId, { offerId: this.state?.offerId ?? null });
          this.state = null;
          return;
        }
        offerLog(`refreshed ${orderId} from backend — ${fresh.orderStatus}`);
        // The REST copy has no offer; keep the one this alert is counting down.
        this.state = fresh.withOfferFrom(this.state!);
      },
      // A failure here is not proof the order is gone — it is far more often a
      // flaky connection on a phone that just woke up. The push-derived card
      // stays up; accept is what finds out for certain.
      failure: (e) => offerLog(`refresh failed for ${orderId}: ${e.message}`),
    });
  }

  /**
   * Accepts the offer on screen.
   *
   * Returns the repository result so the caller can report a failure — an
   * accept that loses the race to another rider must say so.
   */
  async accept(): Promise<Result<DeliveryOrder, AppError> | null> {
    const order = this.state;
    if (order == null) return null;
    this.resolve(order.id, { offerId: order.offerId });
    // Don't clear state yet — IncomingOrderScreen keeps its loader up until
    // the API actually comes back.
    try {
      return await this.ref.read(ordersControllerProvider.notifier).acceptOrder(order.id);
    } finally {
      // On success ordersController immediately raises ActiveTripScreen, so
      // dropping the alert here is a seamless handover. In `finally` so an
      // unexpected throw cannot leave the card stuck on its spinner.
      this.state = null;
    }
  }

  async decline(): Promise<void> {
    const order = this.state;
    if (order == null) return;
    this.resolve(order.id, { offerId: order.offerId });
    this.state = null;
    await this.ref.read(ordersControllerProvider.notifier).rejectOrder(order.id);
  }

  /**
   * Countdown ran out client-side — best-effort notify the backend so it can
   * reassign sooner. The BullMQ `processDispatchTimeout` job remains the
   * authoritative fallback if this call never arrives.
   */
  expire(): Promise<void> {
    return this.decline();
  }

  dismiss() {
    this.state = null;
  }

  /**
   * Raises the alert for an order the partner tapped on the native overlay.
   *
   * Only the id crosses over, so the order is fetched fresh — by the time they
   * tap, the offer may already be gone.
   */
  async showById(orderId: string, { autoAccept = false }: { autoAccept?: boolean } = {}): Promise<void> {
    // The live offer for this order, from the list of offers made to this rider
    // right now. It carries the offer id and the real deadline; the order
    // details do not. Skipped for a first ACCEPT on the overlay, which must
    // not wait on it.
    const resolvedBefore = this.resolvedAt.has(orderId);
    let live = null as DeliveryOrder | null;
    if (resolvedBefore || !autoAccept) {
      const offers = await this.ref.read(ordersRepositoryProvider).getAvailableOrders();
      offers.when({
        success: (list) => {
          for (const o of list) {
            if (o.id === orderId && o.offerId != null) live = o;
          }
        },
        failure: (e) => offerLog(`showById(${orderId}) offer lookup failed: ${e.message}`),
      });
    }
    const offer = live;

    // Resolved here earlier: only a new offer (a later round) gets through.
    if (resolvedBefore) {
      if (offer == null || this.alreadyAnswered(offer)) return;
      this.resolvedAt.delete(orderId);
    }

    // ACCEPT on the overlay is the decision, not a request to be asked again.
    // The order goes straight to the accept call and the trip screen comes up
    // from ordersController; the card is never built.
    if (autoAccept) {
      offerLog(`accepting ${orderId} from the overlay — skipping the card`);
      this.resolve(orderId, { offerId: offer?.offerId ?? null });
      // An offer that arrived over the socket while backgrounded is already
      // held as the in-app card; left up, it asked the rider to accept the
      // order they had just accepted on the native card.
      if (this.state?.id === orderId) this.state = null;
      const result = await this.ref.read(ordersControllerProvider.notifier).acceptOrder(orderId);
      result.when({
        success: (order) => offerLog(`accepted ${orderId} — ${order.currentPhase}`),
        // Almost always "another partner got there first". The alert is already
        // gone; refreshing the list puts the partner back on solid ground.
        failure: (e) => {
          offerLog(`accept from overlay failed for ${orderId}: ${e.message}`);
          // No card is up to report it on, and "You already have N active
          // deliveries" must reach the rider, not just the log.
          showSnackBar({ message: e.message });
          void this.ref.read(ordersControllerProvider.notifier).refreshAvailable();
        },
      });
      return;
    }

    if (offer != null) {
      this.show(offer);
      return;
    }
    const result = await this.ref.read(ordersRepositoryProvider).getOrderDetails(orderId);
    result.when({
      success: (o) => this.show(o),
      failure: (e) => offerLog(`showById(${orderId}) failed: ${e.message}`),
    });
  }

  /**
   * Reports rejections the partner made on the overlay while the app was not
   * running. Best effort — the server's dispatch timeout covers any that fail.
   */
  async flushOverlayRejections({ except }: { except?: string | null } = {}): Promise<void> {
    const pending = await NewOrderOverlayBridge.takePendingRejections();
    for (const orderId of pending) {
      // Answered again since: the rider just opened or accepted it, or already
      // has it. A reject sent now would take that order off them.
      if (orderId === except || this.state?.id === orderId || this.activeIds.has(orderId) || this.isActiveTrip(orderId)) {
        offerLog(`dropped old overlay rejection for ${orderId}`);
        continue;
      }
      offerLog(`flushing overlay rejection for ${orderId}`);
      this.resolvedAt.set(orderId, new Date());
      await this.ref.read(ordersControllerProvider.notifier).rejectOrder(orderId);
    }
  }
}

export const incomingOrderControllerProvider = NotifierProvider<IncomingOrderController, DeliveryOrder | null>(
  () => new IncomingOrderController(),
);
