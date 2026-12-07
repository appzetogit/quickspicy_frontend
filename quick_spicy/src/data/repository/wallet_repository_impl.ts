import type { WalletRepository } from '../../domain/repository/wallet_repository';
import type { AccountRemoteDataSource } from '../datasources/account_remote_datasource';
import type { CashbackHistory, CashbackSettings, RefundHistory, WalletModel } from '../models/wallet_model';

export class WalletRepositoryImpl implements WalletRepository {
  constructor(private readonly _remoteDataSource: AccountRemoteDataSource) {}

  async getWallet(): Promise<WalletModel> {
    return await this._remoteDataSource.getWallet();
  }

  async createTopupOrder(amount: number): Promise<Record<string, any>> {
    return await this._remoteDataSource.createTopupOrder(amount);
  }

  async verifyTopup({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    amount,
  }: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
    amount: number;
  }): Promise<WalletModel> {
    return await this._remoteDataSource.verifyTopup({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      amount,
    });
  }

  getCashbackHistory(): Promise<CashbackHistory> {
    return this._remoteDataSource.getCashbackHistory();
  }

  getRefundHistory(): Promise<RefundHistory> {
    return this._remoteDataSource.getRefundHistory();
  }

  getCashbackSettings(): Promise<CashbackSettings> {
    return this._remoteDataSource.getCashbackSettings();
  }
}
