import type { SearchResult } from '../../../domain/model/search_result';

export enum SearchMode {
  home = 'home',
  store99 = 'store99',
}

export class SearchState {
  readonly query: string;
  readonly mode: SearchMode;
  readonly results: SearchResult[];
  readonly suggestions: string[];
  readonly recentSearches: string[];
  readonly isSearching: boolean;
  readonly isListening: boolean;
  readonly recognizedText: string;
  readonly errorMessage: string | null;
  readonly speechError: string | null;

  constructor(
    p: {
      query?: string;
      mode?: SearchMode;
      results?: SearchResult[];
      suggestions?: string[];
      recentSearches?: string[];
      isSearching?: boolean;
      isListening?: boolean;
      recognizedText?: string;
      errorMessage?: string | null;
      speechError?: string | null;
    } = {},
  ) {
    this.query = p.query ?? '';
    this.mode = p.mode ?? SearchMode.home;
    this.results = p.results ?? [];
    this.suggestions = p.suggestions ?? [];
    this.recentSearches = p.recentSearches ?? [];
    this.isSearching = p.isSearching ?? false;
    this.isListening = p.isListening ?? false;
    this.recognizedText = p.recognizedText ?? '';
    this.errorMessage = p.errorMessage ?? null;
    this.speechError = p.speechError ?? null;
  }

  /** Like the Dart copyWith: errorMessage / speechError reset to null unless passed. */
  copyWith(p: {
    query?: string;
    mode?: SearchMode;
    results?: SearchResult[];
    suggestions?: string[];
    recentSearches?: string[];
    isSearching?: boolean;
    isListening?: boolean;
    recognizedText?: string;
    errorMessage?: string | null;
    speechError?: string | null;
  }): SearchState {
    return new SearchState({
      query: p.query ?? this.query,
      mode: p.mode ?? this.mode,
      results: p.results ?? this.results,
      suggestions: p.suggestions ?? this.suggestions,
      recentSearches: p.recentSearches ?? this.recentSearches,
      isSearching: p.isSearching ?? this.isSearching,
      isListening: p.isListening ?? this.isListening,
      recognizedText: p.recognizedText ?? this.recognizedText,
      errorMessage: p.errorMessage ?? null,
      speechError: p.speechError ?? null,
    });
  }
}
