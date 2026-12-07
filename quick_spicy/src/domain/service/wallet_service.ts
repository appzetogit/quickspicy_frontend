import type { WalletRepository } from '../repository/wallet_repository';
import type { CashbackHistory, CashbackSettings, RefundHistory, WalletModel } from '../../data/models/wallet_model';

export class WalletService {
  private readonly _repository: WalletRepository;

  constructor(repository: WalletRepository) {
    this._repository = repository;
  }

  /**
   * A wallet with no top-ups/cashback yet legitimately has zero balance and
   * no transactions — that's real data, not a loading/error state, so it's
   * returned as-is rather than papered over with sample rows.
   */
  fetchWalletData(): Promise<WalletModel> {
    return this._repository.getWallet();
  }

  fetchCashbackHistory(): Promise<CashbackHistory> {
    return this._repository.getCashbackHistory();
  }

  fetchRefundHistory(): Promise<RefundHistory> {
    return this._repository.getRefundHistory();
  }

  fetchCashbackSettings(): Promise<CashbackSettings> {
    return this._repository.getCashbackSettings();
  }

  /** Business validation for top up amount. */
  isValidTopupAmount(amount: number): boolean {
    // Same rule as the backend (createWalletTopupOrder): above 0, up to ₹50,000.
    return amount >= 1 && amount <= 50000;
  }
}
