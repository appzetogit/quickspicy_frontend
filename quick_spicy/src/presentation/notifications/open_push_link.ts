import { Linking } from 'react-native';
import type { PushDeepLink } from '../../platform/notifications/push_service';
import { router } from '../../ui/router';
import { ChatArgs } from '../chat/screens/chat_screen';
import { RouteNames } from '../navigation/route_names';
import { openCancelledOrder } from '../orders/utils/cancelled_order_exit';

/**
 * Opens what a notification is about — shared by tray taps and the
 * Notifications screen (QA #135). See [PushDeepLink.route].
 */
export function openPushLink(link: PushDeepLink) {
  const orderId = link.trackableOrderId;
  // A chat message opens that chat: the rider's for an order, otherwise support.
  if (link.isChat) {
    const hasOrder = orderId != null && orderId.length > 0;
    // Support and the rider are separate threads on the same order.
    const fromRider = hasOrder && link.peerRole !== 'support';
    if (hasOrder) void router.push(`/orders/details/${orderId}`);
    void router.push(
      RouteNames.chat,
      new ChatArgs({
        orderId: hasOrder ? orderId! : '',
        peerName: fromRider ? 'Delivery Partner' : 'Support',
        peerRole: fromRider ? 'DELIVERY_PARTNER' : 'ADMIN',
      }),
    );
    return;
  }
  if (link.isOrderCancelledForCustomer && orderId != null && orderId.length > 0) {
    openCancelledOrder(orderId);
    return;
  }
  const target = link.route;
  if (target.startsWith('/')) {
    // Already on the list: nothing to push.
    if (target !== RouteNames.notifications || router.currentPath !== RouteNames.notifications) void router.push(target);
  } else void Linking.openURL(target);
}

