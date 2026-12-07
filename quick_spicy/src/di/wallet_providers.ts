import { Provider } from '../core/state/riverpod';
import { WalletRepositoryImpl } from '../data/repository/wallet_repository_impl';
import type { WalletRepository } from '../domain/repository/wallet_repository';
import { WalletService } from '../domain/service/wallet_service';
import { accountRemoteDataSourceProvider } from './account_providers';

export const walletRepositoryProvider = Provider<WalletRepository>((ref) => {
  const remote = ref.watch(accountRemoteDataSourceProvider);
  return new WalletRepositoryImpl(remote);
});

export const walletServiceProvider = Provider<WalletService>((ref) => {
  const repository = ref.watch(walletRepositoryProvider);
  return new WalletService(repository);
});
