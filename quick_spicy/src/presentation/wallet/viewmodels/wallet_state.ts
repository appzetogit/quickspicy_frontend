import { CashbackSettings, WalletModel, WalletTransaction } from '../../../data/models/wallet_model';

export enum WalletStatus {
  initial = 'initial',
  loading = 'loading',
  success = 'success',
  error = 'error',
}

export enum WalletFilterTab {
  all = 'all',
  creditsAndCashback = 'creditsAndCashback',
  refunds = 'refunds',
}

export class WalletState {
  readonly status: WalletStatus;
  readonly wallet: WalletModel;
  readonly selectedTab: WalletFilterTab;
  readonly errorMessage: string | null;

  /// From `GET /food/user/cashback` — richer per-order total than what can be
  /// derived from the plain wallet ledger alone.
  readonly totalCashbackEarned: number;

  /// From `GET /food/user/refunds`.
  readonly totalRefunded: number;

  /// From `GET /food/admin/cashback-settings/public`. Null while loading/on
  /// failure — the banner simply doesn't render rather than guessing values.
  readonly cashbackSettings: CashbackSettings | null;

  readonly isToppingUp: boolean;

  /** The server's reason top-up is off (Razorpay not configured); '' while it is available. */
  readonly topUpUnavailable: string;

  constructor(
    p: {
      status?: WalletStatus;
      wallet?: WalletModel;
      selectedTab?: WalletFilterTab;
      errorMessage?: string | null;
      totalCashbackEarned?: number;
      totalRefunded?: number;
      cashbackSettings?: CashbackSettings | null;
      isToppingUp?: boolean;
      topUpUnavailable?: string;
    } = {},
  ) {
    this.status = p.status ?? WalletStatus.initial;
    this.wallet = p.wallet ?? new WalletModel({});
    this.selectedTab = p.selectedTab ?? WalletFilterTab.all;
    this.errorMessage = p.errorMessage ?? null;
    this.totalCashbackEarned = p.totalCashbackEarned ?? 0;
    this.totalRefunded = p.totalRefunded ?? 0;
    this.cashbackSettings = p.cashbackSettings ?? null;
    this.isToppingUp = p.isToppingUp ?? false;
    this.topUpUnavailable = p.topUpUnavailable ?? '';
  }

  get filteredTransactions(): WalletTransaction[] {
    switch (this.selectedTab) {
      case WalletFilterTab.creditsAndCashback:
        return this.wallet.credits;
      case WalletFilterTab.refunds:
        return this.wallet.refunds;
      case WalletFilterTab.all:
      default:
        return this.wallet.transactions;
    }
  }

  /// Same `??` semantics as the Dart copyWith: passing null keeps the old value.
  copyWith(
    p: Partial<{
      status: WalletStatus | null;
      wallet: WalletModel | null;
      selectedTab: WalletFilterTab | null;
      errorMessage: string | null;
      totalCashbackEarned: number | null;
      totalRefunded: number | null;
      cashbackSettings: CashbackSettings | null;
      isToppingUp: boolean | null;
      topUpUnavailable: string | null;
    }>,
  ): WalletState {
    return new WalletState({
      status: p.status ?? this.status,
      wallet: p.wallet ?? this.wallet,
      selectedTab: p.selectedTab ?? this.selectedTab,
      errorMessage: p.errorMessage ?? this.errorMessage,
      totalCashbackEarned: p.totalCashbackEarned ?? this.totalCashbackEarned,
      totalRefunded: p.totalRefunded ?? this.totalRefunded,
      cashbackSettings: p.cashbackSettings ?? this.cashbackSettings,
      isToppingUp: p.isToppingUp ?? this.isToppingUp,
      topUpUnavailable: p.topUpUnavailable ?? this.topUpUnavailable,
    });
  }
}
