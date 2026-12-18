import { openCashfreeCheckout } from './cashfree_checkout';
import type { WalletRepository } from '../../features/wallet/data/wallet_repository';

/**
 * A cash deposit through Cashfree, used when the backend answers the deposit
 * order with paymentGateway "cashfree" (picked in admin → 3rd Party). Returns
 * the message to show. The server settles on what Cashfree says was paid.
 */
export async function depositWithCashfree(
  repo: WalletRepository,
  cashfree: Record<string, any> | null | undefined,
): Promise<{ ok: boolean; message: string }> {
  if (!cashfree?.['paymentSessionId'] || !cashfree?.['orderId']) {
    return { ok: false, message: 'Unable to start the deposit — payments are not set up' };
  }
  const shown = await openCashfreeCheckout({
    paymentSessionId: `${cashfree['paymentSessionId']}`,
    environment: cashfree['environment'],
  });
  const result = await repo.verifyCashfreeDeposit(`${cashfree['orderId']}`);
  return result.when({
    success: () => ({ ok: true, message: 'Cash deposited successfully' }),
    failure: (e: any) => {
      if (shown === 'cancelled') return { ok: false, message: 'Payment cancelled' };
      return { ok: false, message: `${e?.message || 'Payment failed'}` };
    },
  });
}
