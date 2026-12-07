import { Provider } from '../core/state/riverpod';
import { SearchLocalDataSourceImpl, type SearchLocalDataSource } from '../data/datasources/search_local_datasource';
import { SearchRemoteDataSourceImpl, type SearchRemoteDataSource } from '../data/datasources/search_remote_datasource';
import { SearchRepositoryImpl } from '../data/repository/search_repository_impl';
import type { SearchRepository } from '../domain/repository/search_repository';
import { SearchService } from '../domain/service/search_service';
import { SpeechService } from '../platform/speech/speech_service';
import { catalogRemoteDataSourceProvider } from './catalog_providers';

export const speechServiceProvider = Provider<SpeechService>((ref) => {
  return new SpeechService();
});

export const searchLocalDataSourceProvider = Provider<SearchLocalDataSource>((ref) => {
  return new SearchLocalDataSourceImpl();
});

export const searchRemoteDataSourceProvider = Provider<SearchRemoteDataSource>((ref) => {
  return new SearchRemoteDataSourceImpl(
    ref.watch(catalogRemoteDataSourceProvider),
    // Restaurants are shown by distance range, not by zone: zones decide
    // delivery fees and COD, not which restaurants a customer may see. A
    // customer in one zone kept seeing nothing from the next one 5 km away.
    () => null,
  );
});

export const searchRepositoryProvider = Provider<SearchRepository>((ref) => {
  const remote = ref.watch(searchRemoteDataSourceProvider);
  const local = ref.watch(searchLocalDataSourceProvider);
  return new SearchRepositoryImpl({ remoteDataSource: remote, localDataSource: local });
});

export const searchServiceProvider = Provider<SearchService>((ref) => {
  const repository = ref.watch(searchRepositoryProvider);
  return new SearchService(repository);
});
