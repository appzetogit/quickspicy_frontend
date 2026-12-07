/**
 * Where a tapped notification takes the rider — the system push (cold start,
 * background, foreground heads-up) and a row in the in-app inbox alike.
 *
 * Routed by the push `type` plus its ids (orderId / orderMongoId, ticketId,
 * peerRoleCode / peerId). Inbox rows carry the push data in `metadata`.
 *
 * Pushes whose tap is already handled elsewhere are skipped when `fromPush`:
 *  * chat            → main.tsx `_openChatFromTap` (trip-aware)
 *  * new_order       → IncomingOrderController raises the offer popup
 *  * incentive_*     → EarningAddonsController opens Earnings
 *  * cash_limit_*    → main.tsx shows the deposit sheet
 */
import { read } from '../state/riverpod';
import { router } from '../../ui/router';
import { _authRoutes, _prelaunchRoutes } from '../router/router_notifier';
import { mainTabIndexProvider } from '../../features/main/presentation/screens/main_screen';
import { ordersControllerProvider } from '../../features/orders/application/orders_controller';
import { OrdersLoaded } from '../../features/orders/application/orders_state';
import { activeTripVisibilityControllerProvider } from '../../features/orders/application/active_trip_visibility_controller';
import { unreadNotificationsProvider } from '../../features/notifications/application/unread_notifications_controller';

type Json = Record<string, any>;

const _s = (v: unknown) => (v == null ? '' : String(v)).trim();

/** Until the rider is past splash / login, navigating would be undone by the redirect. */
function _whenSignedInShell(fn: () => void, deadline = Date.now() + 20000) {
  const p = router.currentPath;
  const ready = !_prelaunchRoutes.has(p) && !_authRoutes.has(p) && p !== '/app-permissions';
  if (ready) fn();
  else if (Date.now() < deadline) setTimeout(() => _whenSignedInShell(fn, deadline), 300);
}

function _tab(index: number) {
  router.go('/main');
  read(mainTabIndexProvider.notifier).setIndex(index);
}

const _roleNames: Record<string, string> = { customer: 'USER', restaurant: 'RESTAURANT', support: 'ADMIN', rider: 'DELIVERY_PARTNER' };

function _openChat(data: Json) {
  const orderId = _s(data['orderId']);
  const rawRole = _s(data['peerRoleCode'] ?? data['senderRole'] ?? data['peerRole']);
  const role = _roleNames[rawRole.toLowerCase()] ?? rawRole.toUpperCase();
  const peerRole = role.length > 0 ? role : orderId.length === 0 ? 'ADMIN' : 'USER';
  const name = _s(data['senderName']);
  void router.push('/chat', {
    peerRole,
    peerId: _s(data['peerId']) || null,
    orderId: orderId || null,
    title: name || (peerRole === 'ADMIN' ? 'Support' : peerRole === 'RESTAURANT' ? 'Restaurant' : 'Customer'),
  });
}

function _openOrder(orderId: string) {
  const orders = read(ordersControllerProvider);
  if (orders instanceof OrdersLoaded && orders.activeOrders.some((o) => o.id === orderId)) {
    read(ordersControllerProvider.notifier).showOrder(orderId);
    read(activeTripVisibilityControllerProvider.notifier).show();
    return;
  }
  // TripDetailScreen fetches GET /orders/:id itself from `_id`.
  void router.push('/trip-details', { _id: orderId });
}

let _last = { key: '', at: 0 };

export function routeNotification(raw: Json, { fromPush }: { fromPush: boolean }): void {
  // Cold start can report the same tap twice (FCM initial message + the
  // expo launch response); open it once.
  const key = JSON.stringify(raw);
  if (key === _last.key && Date.now() - _last.at < 3000) return;
  _last = { key, at: Date.now() };
  const data: Json = { ...(raw['metadata'] && typeof raw['metadata'] === 'object' ? raw['metadata'] : {}), ...raw };
  const type = _s(data['type'] ?? data['event']).toLowerCase();
  const category = _s(raw['category']).toLowerCase();
  const orderId = _s(data['orderMongoId'] ?? data['orderId']);
  const ticketId = _s(data['ticketId']);

  if (fromPush) void read(unreadNotificationsProvider.notifier).refresh();

  const isChat = type === 'chat' || type === 'chat_message';
  const isOffer = type === 'new_order' || type.includes('offer') || type === 'order_taken';
  const isIncentive = type.startsWith('incentive_');
  const isCashLimit = type.startsWith('cash_limit');
  if (fromPush && (isChat || isIncentive || isCashLimit)) return;

  _whenSignedInShell(() => {
    if (isChat) return _openChat(data);
    if (isOffer) {
      _tab(0);
      // From the inbox: the 15 s poll's refresh raises a still-live offer.
      if (!fromPush) void read(ordersControllerProvider.notifier).refreshAvailable();
      return;
    }
    if (isIncentive || type.includes('bonus') || type.includes('addon') || type.includes('earning')) {
      if (type === 'referral_bonus') return void router.push('/refer-earn');
      return _tab(1);
    }
    if (isCashLimit || /withdraw|wallet|deposit|payout|settlement|bank_change|payment/.test(type)) {
      return void router.push('/wallet');
    }
    if (ticketId.length > 0 || type.includes('support') || category === 'support') {
      return void router.push('/help');
    }
    if (orderId.length > 0 && type !== 'order_deassigned') return _openOrder(orderId);
    if (type.startsWith('order') || category === 'order') return _tab(0);
    if (fromPush) void router.push('/notifications');
  });
}
