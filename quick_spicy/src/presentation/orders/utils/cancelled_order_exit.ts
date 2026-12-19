import { read } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { router } from '../../../ui/router';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { RouteNames } from '../../navigation/route_names';
import { activeOrderViewModelProvider } from '../viewmodels/active_order_viewmodel';

/** Orders this session has already been sent home for. */
const handledOrderIds = new Set<string>();

/** The cancellation screen for an order; `message` shows until it has loaded. */
export function openCancelledOrder(orderId: string, message?: string | null): void {
  handledOrderIds.add(orderId);
  router.go(`/orders/cancelled/${orderId}`, { message });
}

/**
 * Takes the customer off an order once it is cancelled. One cancelled by the
 * restaurant or support opens the cancellation screen, which they acknowledge
 * to go home; their own cancel goes straight home with a toast.
 *
 * One entry point because several things notice the same cancellation: the
 * socket, the tracking screen's REST poll, and the customer's own cancel. Each
 * used to navigate on its own, and two `go` calls in one frame tear the shell
 * down twice. The first caller for an order wins; the rest are no-ops.
 *
 * Uses the app-wide container / router, so it works from a screen that is
 * about to be disposed by the very navigation it triggers.
 *
 * [byCustomer] is for the customer's own cancel: the toast confirms what they
 * asked for rather than reporting something that happened to them. [status]
 * says the same when the news comes from the socket, which can beat the
 * customer's own cancel request back.
 */
export function leaveCancelledOrder({
  orderId,
  message,
  status,
  byCustomer = status === 'cancelled_by_user',
}: {
  orderId: string;
  message?: string | null;
  status?: string | null;
  byCustomer?: boolean;
}): void {
  if (orderId.length > 0) {
    if (handledOrderIds.has(orderId)) return;
    handledOrderIds.add(orderId);
  }

  // Off Home's floating order card now, before navigating there: it held the
  // order until its next fetch, so Home showed it for a moment, then not.
  if (orderId.length > 0) {
    read(activeOrderViewModelProvider.notifier).dismiss(orderId);
  }

  // WidgetsBinding.addPostFrameCallback
  requestAnimationFrame(() => {
    if (!byCustomer && orderId.length > 0) {
      Haptics.error();
      openCancelledOrder(orderId, message);
      return;
    }
    const text = (message ?? '').trim();
    const shown = text.length > 0 ? text : 'Your order has been cancelled';
    if (byCustomer) {
      Haptics.success();
      AppSnackbar.success(shown);
    } else {
      Haptics.error();
      AppSnackbar.error(shown, { duration: 4000 });
    }
    router.go(RouteNames.home);
  });
}
