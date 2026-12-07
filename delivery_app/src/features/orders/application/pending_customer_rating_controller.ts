import { Notifier, NotifierProvider } from '../../../core/state/riverpod';
import type { DeliveryOrder } from '../data/models/delivery_order';

/**
 * Single source of truth for the auto-shown "Rate the customer" prompt.
 * `null` means no pending prompt; non-null means "show it now" — set by
 * OrdersController.completeOrder right after a successful delivery
 * completion, and rendered as a global overlay in main.tsx regardless of
 * which screen the app lands on afterward.
 */
export class PendingCustomerRatingController extends Notifier<DeliveryOrder | null> {
  build(): DeliveryOrder | null {
    return null;
  }

  show(order: DeliveryOrder) {
    this.state = order;
  }

  dismiss() {
    this.state = null;
  }
}

export const pendingCustomerRatingControllerProvider = NotifierProvider<
  PendingCustomerRatingController,
  DeliveryOrder | null
>(() => new PendingCustomerRatingController());
