import { Notifier, NotifierProvider } from '../../../core/state/riverpod';

import { paymentGatewayProvider } from '../../../di/payment_providers';
import { walletServiceProvider } from '../../../di/wallet_providers';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { PaymentOutcome } from '../../../platform/payment/payment_gateway';
import { WalletState, WalletStatus, type WalletFilterTab } from './wallet_state';

export class WalletViewModel extends Notifier<WalletState> {
  build(): WalletState {
    // A wallet belongs to an account: start again when that changes, or the
    // next customer on this phone saw the last one's balance.
    this.ref.watch(authViewModelProvider.select((s) => s.value?.id ?? null));
    void Promise.resolve().then(() => this._loadAll());
    return new WalletState({ status: WalletStatus.loading });
  }

  private async _loadAll(): Promise<void> {
    await Promise.all([
      this.loadWallet(),
      this._loadCashbackSummary(),
      this._loadRefundSummary(),
      this._loadCashbackSettings(),
    ]);
  }

  /** Balance, transactions and refund total again — a refund credited since the last visit shows up. */
  async refresh(): Promise<void> {
    this.state = this.state.copyWith({ topUpUnavailable: '' });
    await Promise.all([this.loadWallet({ isRefresh: true }), this._loadRefundSummary(), this._loadCashbackSummary()]);
  }

  async loadWallet({ isRefresh = false }: { isRefresh?: boolean } = {}): Promise<void> {
    if (!isRefresh) {
      this.state = this.state.copyWith({ status: WalletStatus.loading, errorMessage: null });
    } else {
      this.state = this.state.copyWith({ errorMessage: null });
    }
    try {
      const service = this.ref.read(walletServiceProvider);
      const wallet = await service.fetchWalletData();
      this.state = this.state.copyWith({ status: WalletStatus.success, wallet });
    } catch (e) {
      this._log(`loadWallet() failed: ${e}`);
      this.state = this.state.copyWith({
        status: WalletStatus.error,
        errorMessage: 'Failed to load wallet information. Please check your connection.',
      });
    }
  }

  private async _loadCashbackSummary(): Promise<void> {
    try {
      const history = await this.ref.read(walletServiceProvider).fetchCashbackHistory();
      this.state = this.state.copyWith({ totalCashbackEarned: history.totalEarned });
    } catch (e) {
      // Non-fatal — the balance card and transaction list still work.
      this._log(`_loadCashbackSummary() failed: ${e}`);
    }
  }

  private async _loadRefundSummary(): Promise<void> {
    try {
      const history = await this.ref.read(walletServiceProvider).fetchRefundHistory();
      this.state = this.state.copyWith({ totalRefunded: history.totalRefunded });
    } catch (e) {
      // Non-fatal.
      this._log(`_loadRefundSummary() failed: ${e}`);
    }
  }

  private async _loadCashbackSettings(): Promise<void> {
    try {
      const settings = await this.ref.read(walletServiceProvider).fetchCashbackSettings();
      this.state = this.state.copyWith({ cashbackSettings: settings });
    } catch (e) {
      // Banner just doesn't show.
      this._log(`_loadCashbackSettings() failed: ${e}`);
    }
  }

  private _log(msg: string) {
    if (__DEV__) console.log(`[Wallet] ${msg}`);
  }

  setFilterTab(tab: WalletFilterTab) {
    this.state = this.state.copyWith({ selectedTab: tab });
  }

  /// Real Razorpay top-up: creates the order, opens the sheet, verifies, then
  /// reloads the wallet from the server so the balance shown is never a
  /// locally-guessed number.
  async addMoney(amount: number): Promise<string> {
    const service = this.ref.read(walletServiceProvider);
    if (!service.isValidTopupAmount(amount)) {
      return 'Enter an amount between ₹1 and ₹50,000.';
    }

    const user = this.ref.read(authViewModelProvider).value;
    this.state = this.state.copyWith({ isToppingUp: true });
    try {
      const result = await this.ref.read(paymentGatewayProvider).topUp({
        amount,
        customerName: user?.name ?? '',
        customerPhone: user?.phone ?? '',
        customerEmail: user?.email,
      });
      if (result.outcome === PaymentOutcome.success || result.outcome === PaymentOutcome.pending) {
        // Pending can still have been credited (verify hiccup): show what the server holds.
        await this.loadWallet({ isRefresh: true });
      }
      // The API answers "Wallet top-up is not available right now" while Razorpay
      // is not configured: the button stays off with that reason, not a retry loop.
      if (result.outcome !== PaymentOutcome.success && /not available|unavailable/i.test(result.message)) {
        this.state = this.state.copyWith({ topUpUnavailable: result.message });
      }
      return result.message;
    } catch (e) {
      this._log(`addMoney() failed: ${e}`);
      return 'Could not start the payment. Please try again.';
    } finally {
      this.state = this.state.copyWith({ isToppingUp: false });
    }
  }
}

export const walletViewModelProvider = NotifierProvider<WalletViewModel, WalletState>(() => new WalletViewModel());
