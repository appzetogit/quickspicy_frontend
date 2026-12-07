import { Provider } from '../core/state/riverpod';
import { FavoritesRemoteDataSource } from '../data/datasources/favorites_remote_datasource';
import { FavoritesRepositoryImpl } from '../data/repository/favorites_repository_impl';
import type { FavoritesRepository } from '../domain/repository/favorites_repository';
import { apiClientProvider } from './network_providers';

export const favoritesRemoteDataSourceProvider = Provider<FavoritesRemoteDataSource>((ref) => {
  return new FavoritesRemoteDataSource(ref.watch(apiClientProvider));
});

export const favoritesRepositoryProvider = Provider<FavoritesRepository>((ref) => {
  const remote = ref.watch(favoritesRemoteDataSourceProvider);
  return new FavoritesRepositoryImpl(remote);
});
