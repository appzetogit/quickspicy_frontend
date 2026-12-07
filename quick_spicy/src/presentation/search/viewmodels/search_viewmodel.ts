import { Notifier, NotifierProvider } from '../../../core/state/riverpod';
import { searchServiceProvider, speechServiceProvider } from '../../../di/search_providers';
import type { SearchService } from '../../../domain/service/search_service';
import type { SpeechService } from '../../../platform/speech/speech_service';
import { SearchMode, SearchState } from './search_state';

export class SearchViewModel extends Notifier<SearchState> {
  private searchService!: SearchService; // re-assigned on every rebuild
  private speechService!: SpeechService; // re-assigned on every rebuild
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;
  /** Bumped per query, so a slow answer for "bir" cannot land over "biryani". */
  private requestSeq = 0;

  build(): SearchState {
    this.searchService = this.ref.watch(searchServiceProvider);
    this.speechService = this.ref.watch(speechServiceProvider);
    this.ref.onDispose(() => {
      if (this.debounceTimer) clearTimeout(this.debounceTimer);
    });
    void Promise.resolve().then(() => this.loadRecentSearches());
    return new SearchState();
  }

  async loadRecentSearches(): Promise<void> {
    const recent = await this.searchService.getRecentSearches();
    this.state = this.state.copyWith({ recentSearches: recent });
  }

  setMode(mode: SearchMode) {
    if (this.state.mode === mode) return;
    this.state = this.state.copyWith({ mode, results: [], suggestions: [] });
    if (this.state.query.length > 0) {
      this.onQueryChanged(this.state.query);
    }
  }

  onQueryChanged(text: string) {
    this.state = this.state.copyWith({ query: text, speechError: null });

    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    const seq = ++this.requestSeq;
    if (text.trim().length === 0) {
      this.state = this.state.copyWith({ results: [], suggestions: [], isSearching: false });
      return;
    }

    this.state = this.state.copyWith({ isSearching: true });

    this.debounceTimer = setTimeout(async () => {
      const response =
        this.state.mode === SearchMode.home
          ? await this.searchService.searchHome(text)
          : await this.searchService.searchStore99(text);
      if (seq !== this.requestSeq) return;

      if (response.isSuccess && response.data != null) {
        const results = response.data;
        const suggestions = this.searchService.getSuggestions(text, results);
        this.state = this.state.copyWith({ results, suggestions, isSearching: false });
      } else {
        this.state = this.state.copyWith({
          results: [],
          suggestions: [],
          isSearching: false,
          errorMessage: response.message ?? 'Search failed.',
        });
      }
    }, 300);
  }

  async submitQuery(query: string): Promise<void> {
    const clean = query.trim();
    if (clean.length === 0) return;
    await this.searchService.saveRecentSearch(clean);
    await this.loadRecentSearches();
    this.onQueryChanged(clean);
  }

  async removeRecentSearch(query: string): Promise<void> {
    await this.searchService.removeRecentSearch(query);
    await this.loadRecentSearches();
  }

  async clearRecentSearches(): Promise<void> {
    await this.searchService.clearRecentSearches();
    this.state = this.state.copyWith({ recentSearches: [] });
  }

  // ==================== VOICE SEARCH (MIC) ====================

  async startVoiceSearch({ onSpeechComplete }: { onSpeechComplete?: (text: string) => void } = {}): Promise<void> {
    console.log('[VOICE] Listening started');
    this.state = this.state.copyWith({ isListening: true, recognizedText: '', speechError: null });

    await this.speechService.startListening({
      onResult: (text: string) => {
        console.log('[VOICE] Speech recognized');
        console.log(`[VOICE] Recognized text: "${text}"`);
        this.state = this.state.copyWith({ recognizedText: text });
      },
      onError: (errorMsg: string) => {
        console.log(`[VOICE] Speech recognition error: "${errorMsg}"`);
        this.state = this.state.copyWith({ isListening: false, speechError: errorMsg });
      },
      onDone: () => {
        console.log('[VOICE] Listening stopped');
        const recognized = this.state.recognizedText.trim();
        this.state = this.state.copyWith({ isListening: false });
        if (recognized.length > 0) {
          onSpeechComplete?.(recognized);
        }
      },
    });
  }

  async stopVoiceSearch(): Promise<void> {
    console.log('[VOICE] Listening stopped');
    await this.speechService.stopListening();
    this.state = this.state.copyWith({ isListening: false });
  }

  async cancelVoiceSearch(): Promise<void> {
    console.log('[VOICE] Listening stopped');
    await this.speechService.stopListening();
    this.state = this.state.copyWith({ isListening: false, recognizedText: '', speechError: null });
  }

  clearQuery() {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.requestSeq++;
    this.state = this.state.copyWith({ query: '', results: [], suggestions: [], isSearching: false });
  }
}

export const searchViewModelProvider = NotifierProvider<SearchViewModel, SearchState>(() => new SearchViewModel());
