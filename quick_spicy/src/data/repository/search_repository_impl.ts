import { ApiResponse } from '../../core/network/api_response';
import type { SearchResult } from '../../domain/model/search_result';
import type { SearchRepository } from '../../domain/repository/search_repository';
import type { SearchLocalDataSource } from '../datasources/search_local_datasource';
import type { SearchRemoteDataSource } from '../datasources/search_remote_datasource';

export class SearchRepositoryImpl implements SearchRepository {
  private readonly _remoteDataSource: SearchRemoteDataSource;
  private readonly _localDataSource: SearchLocalDataSource;

  constructor({
    remoteDataSource,
    localDataSource,
  }: {
    remoteDataSource: SearchRemoteDataSource;
    localDataSource: SearchLocalDataSource;
  }) {
    this._remoteDataSource = remoteDataSource;
    this._localDataSource = localDataSource;
  }

  async searchHome(query: string): Promise<ApiResponse<SearchResult[]>> {
    try {
      const results = await this._remoteDataSource.searchHome(query);
      return ApiResponse.success(results);
    } catch (e) {
      return ApiResponse.error<SearchResult[]>(`${e}`);
    }
  }

  async searchStore99(query: string): Promise<ApiResponse<SearchResult[]>> {
    try {
      const results = await this._remoteDataSource.searchStore99(query);
      const eligibleResults = results.filter((r) => r.price == null || r.price <= 99.0);
      return ApiResponse.success(eligibleResults);
    } catch (e) {
      return ApiResponse.error<SearchResult[]>(`${e}`);
    }
  }

  getRecentSearches(): Promise<string[]> {
    return this._localDataSource.getRecentSearches();
  }

  saveRecentSearch(query: string): Promise<void> {
    return this._localDataSource.saveRecentSearch(query);
  }

  clearRecentSearches(): Promise<void> {
    return this._localDataSource.clearRecentSearches();
  }

  removeRecentSearch(query: string): Promise<void> {
    return this._localDataSource.removeRecentSearch(query);
  }
}
