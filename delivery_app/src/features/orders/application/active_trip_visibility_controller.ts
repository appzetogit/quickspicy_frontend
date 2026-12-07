import { Notifier, NotifierProvider } from '../../../core/state/riverpod';
import { ordersControllerProvider } from './orders_controller';
import { OrdersLoaded, type OrdersState } from './orders_state';

/**
 * Tracks whether the full-screen active-trip overlay should be shown on top
 * of whatever route is currently active. Defaults to visible whenever a new
 * order id appears, so a minimized trip re-maximizes automatically the moment
 * a new active order comes in — including a second order accepted while
 * another trip is already open. Switching between open trips, or one of
 * several finishing, is not a new order and leaves it as it is.
 */
export class ActiveTripVisibilityController extends Notifier<boolean> {
  private lastOrderIds: Set<string> = new Set();

  private static idsOf(orders: OrdersState): Set<string> {
    if (!(orders instanceof OrdersLoaded)) return new Set();
    const shown = orders.currentOrder;
    const ids = new Set(orders.activeOrders.map((o) => o.id));
    if (shown != null) ids.add(shown.id);
    return ids;
  }

  build(): boolean {
    this.ref.listen<OrdersState>(ordersControllerProvider, (_previous, next) => {
      const nextIds = ActiveTripVisibilityController.idsOf(next);
      const appeared = [...nextIds].some((id) => !this.lastOrderIds.has(id));
      this.lastOrderIds = nextIds;
      if (appeared) this.state = true;
    });
    this.lastOrderIds = ActiveTripVisibilityController.idsOf(this.ref.read(ordersControllerProvider));
    return true;
  }

  show() {
    this.state = true;
  }

  hide() {
    this.state = false;
  }
}

export const activeTripVisibilityControllerProvider = NotifierProvider<ActiveTripVisibilityController, boolean>(
  () => new ActiveTripVisibilityController(),
);
