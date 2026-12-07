import type { CashbackHistory, CashbackSettings, RefundHistory, WalletModel } from '../../data/models/wallet_model';

/** Domain repository abstraction for user wallet operations. */
export abstract class WalletRepository {
  /** Fetches the user's current wallet balance and transaction ledger. */
  abstract getWallet(): Promise<WalletModel>;

  /** Creates a Razorpay order for wallet top-up. */
  abstract createTopupOrder(amount: number): Promise<Record<string, any>>;

  /** Verifies a Razorpay payment after a wallet top-up. */
  abstract verifyTopup(p: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
    amount: number;
  }): Promise<WalletModel>;

  abstract getCashbackHistory(): Promise<CashbackHistory>;

  abstract getRefundHistory(): Promise<RefundHistory>;

  abstract getCashbackSettings(): Promise<CashbackSettings>;
}
