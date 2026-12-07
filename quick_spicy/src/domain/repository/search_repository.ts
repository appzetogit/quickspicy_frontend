import type { ApiResponse } from '../../core/network/api_response';
import type { SearchResult } from '../model/search_result';

/** Contract for search data access and persistence operations. */
export abstract class SearchRepository {
  abstract searchHome(query: string): Promise<ApiResponse<SearchResult[]>>;
  abstract searchStore99(query: string): Promise<ApiResponse<SearchResult[]>>;
  abstract getRecentSearches(): Promise<string[]>;
  abstract saveRecentSearch(query: string): Promise<void>;
  abstract clearRecentSearches(): Promise<void>;
  abstract removeRecentSearch(query: string): Promise<void>;
}
