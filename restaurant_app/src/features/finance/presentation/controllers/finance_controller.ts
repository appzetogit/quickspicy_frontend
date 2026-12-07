import { AsyncLoading, AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import { financeRepositoryProvider } from '../../data/finance_repository';
import type { FinanceModel } from '../../domain/finance_model';
import type { SubscriptionInvoiceModel } from '../../domain/subscription_invoice_model';
import type { WithdrawalModel } from '../../domain/withdrawal_model';

export class FinanceController extends AsyncNotifier<FinanceModel> {
  build(): Promise<FinanceModel> {
    return this.ref.read(financeRepositoryProvider).getFinance();
  }

  async refresh(): Promise<void> {
    this.state = new AsyncLoading<FinanceModel>();
    this.state = await AsyncValue.guard(() => this.ref.read(financeRepositoryProvider).getFinance());
  }
}

export const financeControllerProvider = AsyncNotifierProvider<FinanceController, FinanceModel>(
  () => new FinanceController(),
);

export class WithdrawalsController extends AsyncNotifier<WithdrawalModel[]> {
  build(): Promise<WithdrawalModel[]> {
    return this.ref.read(financeRepositoryProvider).listWithdrawals();
  }

  async refresh(): Promise<void> {
    this.state = new AsyncLoading<WithdrawalModel[]>();
    this.state = await AsyncValue.guard(() => this.ref.read(financeRepositoryProvider).listWithdrawals());
  }

  async requestWithdrawal({ amount, bankDetails }: { amount: number; bankDetails: Record<string, string> }): Promise<void> {
    await this.ref.read(financeRepositoryProvider).requestWithdrawal({ amount, bankDetails });
    await this.refresh();
    await this.ref.read(financeControllerProvider.notifier).refresh();
  }
}

export const withdrawalsControllerProvider = AsyncNotifierProvider<WithdrawalsController, WithdrawalModel[]>(
  () => new WithdrawalsController(),
);

export class SubscriptionInvoicesController extends AsyncNotifier<SubscriptionInvoiceModel[]> {
  build(): Promise<SubscriptionInvoiceModel[]> {
    return this.ref.read(financeRepositoryProvider).listSubscriptionInvoices();
  }

  async refresh(): Promise<void> {
    this.state = new AsyncLoading<SubscriptionInvoiceModel[]>();
    this.state = await AsyncValue.guard(() => this.ref.read(financeRepositoryProvider).listSubscriptionInvoices());
  }
}

export const subscriptionInvoicesControllerProvider = AsyncNotifierProvider<
  SubscriptionInvoicesController,
  SubscriptionInvoiceModel[]
>(() => new SubscriptionInvoicesController());
