import { invalidate, read, type Ref } from '../state/riverpod';
import { socketServiceProvider } from '../services/socket_service';
import { addonControllerProvider } from '../../features/addons/presentation/controllers/addon_controller';
import { complaintControllerProvider } from '../../features/complaints/presentation/controllers/complaint_controller';
import {
  financeControllerProvider,
  subscriptionInvoicesControllerProvider,
  withdrawalsControllerProvider,
} from '../../features/finance/presentation/controllers/finance_controller';
import { categoryControllerProvider } from '../../features/menu_categories/presentation/controllers/category_controller';
import { menuControllerProvider } from '../../features/menu_items/presentation/controllers/menu_controller';
import { offerControllerProvider } from '../../features/offers/presentation/controllers/offer_controller';
import { liveOrdersControllerProvider } from '../../features/orders/presentation/controllers/live_orders_controller';
import { orderHistoryControllerProvider } from '../../features/orders/presentation/controllers/order_history_controller';
import { restaurantProfileControllerProvider } from '../../features/restaurant_profile/presentation/controllers/restaurant_profile_controller';
import { supportControllerProvider } from '../../features/support/presentation/controllers/support_controller';
import { activeZonesProvider } from '../../features/zones/data/zone_repository';

/**
 * Every provider listed here caches data scoped to *one logged-in
 * restaurant*. None of them are `.autoDispose`, so they stay alive for the
 * whole app process — without this explicit reset, logging out and back in
 * as a different restaurant (without a full app restart) would leave the
 * previous restaurant's data on screen until something happened to trigger
 * a manual pull-to-refresh.
 *
 * Call this whenever the authenticated identity changes: right before a
 * fresh login settles into [AuthAuthenticated], and on every logout path
 * (explicit logout and forced session-expiry alike).
 *
 * RN: [ref] is optional; without it the app-wide container is reset.
 */
export function resetSessionScopedProviders(ref?: Pick<Ref, 'invalidate'>): void {
  const inv = ref != null ? (p: Parameters<Ref['invalidate']>[0]) => ref.invalidate(p) : invalidate;
  inv(restaurantProfileControllerProvider);
  inv(categoryControllerProvider);
  inv(menuControllerProvider);
  inv(addonControllerProvider);
  inv(offerControllerProvider);
  inv(complaintControllerProvider);
  inv(supportControllerProvider);
  inv(financeControllerProvider);
  inv(withdrawalsControllerProvider);
  inv(subscriptionInvoicesControllerProvider);
  inv(liveOrdersControllerProvider);
  // Before any of the above rebuilds (that happens after this returns): the server picked this connection's room by the old login, so the
  // next restaurant on this phone would keep getting the previous one's orders.
  read(socketServiceProvider).disconnect();
  inv(orderHistoryControllerProvider);
  inv(activeZonesProvider);
}
