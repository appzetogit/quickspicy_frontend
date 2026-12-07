import { ApiResponse } from '../../core/network/api_response';
import type { SearchResult } from '../model/search_result';
import type { SearchRepository } from '../repository/search_repository';

function _log(msg: string) {
  // Dart: developer.log(msg, name: 'SEARCH') — the messages carry the tag.
  console.log(msg);
}

/** Business domain service for normalization, search processing, and suggestions. */
export class SearchService {
  private readonly _repository: SearchRepository;

  constructor(repository: SearchRepository) {
    this._repository = repository;
  }

  /** Cleans query text: trims leading/trailing spaces and condenses internal extra spaces. */
  sanitizeQuery(query: string): string {
    return query.trim().replace(/\s+/g, ' ');
  }

  private static readonly _fillerWords = new Set<string>(['and', 'or', 'with', 'also', 'plus', '&', '+']);

  /**
   * Parses a spoken or typed query into search terms by splitting on
   * conjunctions, connectors and punctuation ("pizza and burger"). Plain spaces
   * do not split: "chicken biryani" is one dish, and searching "chicken" and
   * "biryani" separately brought back every chicken dish too.
   */
  parseSearchTerms(query: string): string[] {
    const clean = this.sanitizeQuery(query);
    if (clean.length === 0) return [];

    const rawParts = clean.split(/\b(?:and|or|with|also|plus)\b|[,;&+]/i);

    const terms: string[] = [];
    const seen = new Set<string>();

    for (const part of rawParts) {
      const trimmed = (part ?? '').trim();
      if (trimmed.length < 2) continue;
      const lower = trimmed.toLowerCase();
      if (SearchService._fillerWords.has(lower)) continue;
      if (!seen.has(lower)) {
        seen.add(lower);
        terms.push(trimmed);
      }
    }

    if (terms.length === 0) return [clean];

    if (terms.length > 1 && !terms.map((t) => t.toLowerCase()).includes(clean.toLowerCase())) {
      return [clean, ...terms];
    }

    return terms;
  }

  async searchHome(rawQuery: string): Promise<ApiResponse<SearchResult[]>> {
    const clean = this.sanitizeQuery(rawQuery);
    if (clean.length === 0) return ApiResponse.success<SearchResult[]>([]);

    const terms = this.parseSearchTerms(clean);

    _log(`[SEARCH] Original query: "${clean}"`);
    _log(`[SEARCH] Parsed search terms: [${terms.join(', ')}]`);

    if (terms.length <= 1) {
      _log(`[SEARCH] API request for term "${clean}"`);
      const response = await this._repository.searchHome(clean);
      const count = response.data?.length ?? 0;
      _log(`[SEARCH] API response count for term "${clean}": ${count}`);
      _log(`[SEARCH] Final merged result count: ${count}`);
      return response;
    }

    const responses = await Promise.all(
      terms.map(async (t) => {
        _log(`[SEARCH] API request for term "${t}"`);
        const res = await this._repository.searchHome(t);
        const count = res.data?.length ?? 0;
        _log(`[SEARCH] API response count for term "${t}": ${count}`);
        return res;
      }),
    );

    const merged = SearchService._merge(responses);

    _log(`[SEARCH] Final merged result count: ${merged.length}`);
    return ApiResponse.success(merged);
  }

  async searchStore99(rawQuery: string): Promise<ApiResponse<SearchResult[]>> {
    const clean = this.sanitizeQuery(rawQuery);
    if (clean.length === 0) return ApiResponse.success<SearchResult[]>([]);

    const terms = this.parseSearchTerms(clean);

    _log(`[SEARCH] Original query (Store99): "${clean}"`);
    _log(`[SEARCH] Parsed search terms: [${terms.join(', ')}]`);

    if (terms.length <= 1) {
      _log(`[SEARCH] API request for term "${clean}"`);
      const response = await this._repository.searchStore99(clean);
      const count = response.data?.length ?? 0;
      _log(`[SEARCH] API response count for term "${clean}": ${count}`);
      _log(`[SEARCH] Final merged result count: ${count}`);
      return response;
    }

    const responses = await Promise.all(
      terms.map(async (t) => {
        _log(`[SEARCH] API request for term "${t}"`);
        const res = await this._repository.searchStore99(t);
        const count = res.data?.length ?? 0;
        _log(`[SEARCH] API response count for term "${t}": ${count}`);
        return res;
      }),
    );

    const merged = SearchService._merge(responses);

    _log(`[SEARCH] Final merged result count: ${merged.length}`);
    return ApiResponse.success(merged);
  }

  private static _merge(responses: ApiResponse<SearchResult[]>[]): SearchResult[] {
    const merged: SearchResult[] = [];
    const seenKeys = new Set<string>();

    for (const res of responses) {
      if (res.isSuccess && res.data != null) {
        for (const item of res.data) {
          const key = `${item.type}_${item.id}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            merged.push(item);
          }
        }
      }
    }
    return merged;
  }

  getRecentSearches(): Promise<string[]> {
    return this._repository.getRecentSearches();
  }

  saveRecentSearch(rawQuery: string): Promise<void> {
    const clean = this.sanitizeQuery(rawQuery);
    if (clean.length < 2) return Promise.resolve();
    return this._repository.saveRecentSearch(clean);
  }

  clearRecentSearches(): Promise<void> {
    return this._repository.clearRecentSearches();
  }

  removeRecentSearch(query: string): Promise<void> {
    return this._repository.removeRecentSearch(query);
  }

  /** Generate suggestions dynamically from matching keywords across parsed search terms. */
  getSuggestions(query: string, currentResults: SearchResult[]): string[] {
    const clean = this.sanitizeQuery(query).toLowerCase();
    if (clean.length === 0) return [];

    const terms = this.parseSearchTerms(query).map((t) => t.toLowerCase());

    const set = new Set<string>();
    for (const res of currentResults) {
      const titleLower = res.title.toLowerCase();
      const subLower = res.subtitle.toLowerCase();

      const matches = terms.some((t) => titleLower.includes(t) || subLower.includes(t));
      if (matches) {
        set.add(res.title);
        if (subLower.length < 25 && subLower.length > 0) {
          set.add(res.subtitle);
        }
      }
      if (set.size >= 6) break;
    }
    return [...set];
  }
}
