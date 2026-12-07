import { Provider } from '../core/state/riverpod';
import { AuthRemoteDataSource } from '../data/datasources/auth_remote_datasource';
import { AuthRepositoryImpl } from '../data/repository/auth_repository_impl';
import type { AuthRepository } from '../domain/repository/auth_repository';
import { apiClientProvider, tokenStorageProvider } from './network_providers';

export const authRemoteDataSourceProvider = Provider<AuthRemoteDataSource>((ref) => {
  return new AuthRemoteDataSource(ref.watch(apiClientProvider));
});

export const authRepositoryProvider = Provider<AuthRepository>((ref) => {
  return new AuthRepositoryImpl(ref.watch(authRemoteDataSourceProvider), ref.watch(tokenStorageProvider));
});
