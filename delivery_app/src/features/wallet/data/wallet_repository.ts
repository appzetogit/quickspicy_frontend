/** Port of features/wallet/data/wallet_repository.dart. */
import axios from 'axios';
import { Provider } from '../../../core/state/riverpod';
import { NetworkError, Result, type AppError } from '../../../core/error/result';
import { ApiEndpoints } from '../../../core/network/api_endpoints';
import { dioProvider, type Dio } from '../../../core/network/dio_client';
import { EarningAddon } from './models/earning_addon_model';

type Json = Record<string, any>;

export class WalletRepository {
  private readonly _dio: Dio;

  constructor(dio: Dio) {
    this._dio = dio;
  }

  getWallet(): Promise<Result<Json, AppError>> {
    return this._get(ApiEndpoints.wallet);
  }

  withdraw(amount: number): Promise<Result<Json, AppError>> {
    return this._post(ApiEndpoints.walletWithdraw, { amount });
  }

  createDepositOrder(amount: number): Promise<Result<Json, AppError>> {
    return this._post(ApiEndpoints.walletDepositOrder, { amount });
  }

  verifyDeposit({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    amount,
  }: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
    amount: number;
  }): Promise<Result<Json, AppError>> {
    return this._post(ApiEndpoints.walletDepositVerify, {
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      razorpay_signature: razorpaySignature,
      amount,
    });
  }

  /** A Cashfree deposit: the server asks Cashfree what was paid. */
  verifyCashfreeDeposit(cashfreeOrderId: string): Promise<Result<Json, AppError>> {
    return this._post(ApiEndpoints.walletDepositVerify, { cashfreeOrderId });
  }

  getEarnings({ period }: { period?: string | null } = {}): Promise<Result<Json, AppError>> {
    return this._get(ApiEndpoints.earnings, { query: period != null ? { period } : null });
  }

  getTripHistory({
    period = 'daily',
    date,
    status,
    limit = 50,
  }: { period?: string; date?: string | null; status?: string | null; limit?: number } = {}): Promise<
    Result<Json, AppError>
  > {
    const query: Json = { period };
    if (date != null) query['date'] = date;
    if (status != null) query['status'] = status;
    query['limit'] = limit;
    return this._get(ApiEndpoints.tripHistory, { query });
  }

  getPocketDetails(): Promise<Result<Json, AppError>> {
    return this._get(ApiEndpoints.pocketDetails);
  }

  /**
   * Live incentive offers with the rider's progress on each.
   *
   * `data` is an OBJECT — `{ activeOffer, offers: [...] }` — not a list. This
   * used to require a list, so every response parsed as empty and no
   * incentive was ever shown.
   */
  async getActiveEarningAddons(): Promise<Result<EarningAddon[], AppError>> {
    try {
      const res = await this._dio.get(ApiEndpoints.earningAddonsActive);
      let body: any = res.data;
      if (_isMap(body) && body['data'] != null) body = body['data'];
      const raw = _isMap(body) ? body['offers'] : Array.isArray(body) ? body : null;
      if (!Array.isArray(raw)) return Result.success([]);
      return Result.success(raw.filter(_isMap).map((e) => EarningAddon.fromJson({ ...e })));
    } catch (e) {
      if (!axios.isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  getCashLimit(): Promise<Result<Json, AppError>> {
    return this._get(ApiEndpoints.cashLimit);
  }

  private async _get(path: string, { query }: { query?: Json | null } = {}): Promise<Result<Json, AppError>> {
    try {
      const res = await this._dio.get(path, { params: query ?? undefined });
      return Result.success(res.data['data'] as Json);
    } catch (e) {
      if (!axios.isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  private async _post(path: string, data: Json): Promise<Result<Json, AppError>> {
    try {
      const res = await this._dio.post(path, data);
      return Result.success(res.data['data'] as Json);
    } catch (e) {
      if (!axios.isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  private _mapError(e: { response?: { data?: unknown }; message?: string }): AppError {
    const responseData = e.response?.data;
    const message = _isMap(responseData)
      ? ((responseData['message'] as string | undefined) ??
        (responseData['error'] as string | undefined) ??
        e.message ??
        'Something went wrong')
      : (e.message ?? 'Something went wrong');
    return new NetworkError(message);
  }
}

function _isMap(v: unknown): v is Json {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

export const walletRepositoryProvider = Provider<WalletRepository>((ref) => {
  return new WalletRepository(ref.read(dioProvider));
});
