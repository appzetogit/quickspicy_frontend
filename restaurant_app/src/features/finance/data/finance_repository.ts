import type { AxiosInstance } from 'axios';
import { Provider } from '../../../core/state/riverpod';
import { dioProvider } from '../../../core/network/dio_client';
import { EarningHistory, FinanceModel } from '../domain/finance_model';
import { SubscriptionInvoiceModel } from '../domain/subscription_invoice_model';
import { WithdrawalModel } from '../domain/withdrawal_model';

export class FinanceRepository {
  constructor(private readonly _dio: AxiosInstance) {}

  async getFinance(): Promise<FinanceModel> {
    const response = await this._dio.get('/food/restaurant/finance');
    return FinanceModel.fromJson({ ...(response.data as Record<string, any>) });
  }

  /** Earnings (order by order) and admin payouts between two dates. */
  async getEarningHistory({ from, to, page = 1 }: { from: Date; to: Date; page?: number }): Promise<EarningHistory> {
    const day = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const response = await this._dio.get('/food/restaurant/finance', {
      params: {
        startDate: day(from),
        endDate: day(to),
        page,
        limit: 50,
      },
    });
    return EarningHistory.fromJson({ ...(response.data as Record<string, any>) });
  }

  async listWithdrawals(): Promise<WithdrawalModel[]> {
    const response = await this._dio.get('/food/restaurant/withdrawals');
    const list: any[] = Array.isArray(response.data) ? response.data : [];
    return list.map((e) => WithdrawalModel.fromJson({ ...e }));
  }

  async requestWithdrawal({ amount, bankDetails }: { amount: number; bankDetails: Record<string, string> }): Promise<void> {
    await this._dio.post('/food/restaurant/withdraw', { amount, bankDetails });
  }

  /**
   * GET /food/restaurant/subscription/overview: this month's GMV and estimated
   * plan/fee, the plan catalogue, outstanding dues and the feature flag.
   */
  async getSubscriptionOverview(): Promise<Record<string, any>> {
    const response = await this._dio.get('/food/restaurant/subscription/overview');
    return { ...(response.data as Record<string, any>) };
  }

  async listSubscriptionInvoices(): Promise<SubscriptionInvoiceModel[]> {
    const response = await this._dio.get('/food/restaurant/subscription/invoices');
    const data = { ...(response.data as Record<string, any>) };
    const list: any[] = Array.isArray(data['invoices']) ? data['invoices'] : [];
    return list.map((e) => SubscriptionInvoiceModel.fromJson({ ...e }));
  }

  /** POST /subscription/invoices/:id/pay: a Cashfree payment for that invoice's due. */
  async paySubscriptionInvoice(invoiceId: string): Promise<Record<string, any>> {
    const response = await this._dio.post(`/food/restaurant/subscription/invoices/${invoiceId}/pay`, {});
    return { ...(response.data as Record<string, any>) };
  }

  /** POST /subscription/payments/verify: the server asks Cashfree whether it was paid. */
  async verifySubscriptionPayment(cashfreeOrderId: string): Promise<Record<string, any>> {
    const response = await this._dio.post('/food/restaurant/subscription/payments/verify', { cashfreeOrderId });
    return { ...(response.data as Record<string, any>) };
  }
}

export const financeRepositoryProvider = Provider<FinanceRepository>((ref) => {
  return new FinanceRepository(ref.watch(dioProvider));
});
