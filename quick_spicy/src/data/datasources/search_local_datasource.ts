import AsyncStorage from '@react-native-async-storage/async-storage';

export abstract class SearchLocalDataSource {
  abstract getRecentSearches(): Promise<string[]>;
  abstract saveRecentSearch(query: string): Promise<void>;
  abstract removeRecentSearch(query: string): Promise<void>;
  abstract clearRecentSearches(): Promise<void>;
}

export class SearchLocalDataSourceImpl implements SearchLocalDataSource {
  private static readonly _key = 'recent_searches_list';
  private static readonly _maxRecentCount = 8;

  async getRecentSearches(): Promise<string[]> {
    const raw = await AsyncStorage.getItem(SearchLocalDataSourceImpl._key);
    if (raw == null) return [];
    try {
      const list = JSON.parse(raw);
      return Array.isArray(list) ? list.map((e) => `${e}`) : [];
    } catch (_) {
      return [];
    }
  }

  async saveRecentSearch(query: string): Promise<void> {
    const current = await this.getRecentSearches();
    const updated = [...current].filter((item) => item.toLowerCase() !== query.toLowerCase());
    updated.unshift(query);

    if (updated.length > SearchLocalDataSourceImpl._maxRecentCount) {
      updated.pop();
    }

    await AsyncStorage.setItem(SearchLocalDataSourceImpl._key, JSON.stringify(updated));
  }

  async removeRecentSearch(query: string): Promise<void> {
    const current = await this.getRecentSearches();
    const updated = current.filter((item) => item.toLowerCase() !== query.toLowerCase());
    await AsyncStorage.setItem(SearchLocalDataSourceImpl._key, JSON.stringify(updated));
  }

  async clearRecentSearches(): Promise<void> {
    await AsyncStorage.removeItem(SearchLocalDataSourceImpl._key);
  }
}
