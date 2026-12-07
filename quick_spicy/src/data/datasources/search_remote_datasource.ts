import { SearchResult, SearchResultType } from '../../domain/model/search_result';
import type { FoodModel } from '../models/food_model';
import type { RestaurantModel } from '../models/restaurant_model';
import { UserLocation } from '../../presentation/home/viewmodels/user_location_provider';
import type { CatalogRemoteDataSource } from './catalog_remote_datasource';

export abstract class SearchRemoteDataSource {
  abstract searchHome(query: string): Promise<SearchResult[]>;
  abstract searchStore99(query: string): Promise<SearchResult[]>;
}

/**
 * Server-side search via `GET /food/search/unified`.
 *
 * The endpoint is restaurant-shaped even when the query matched a dish, so
 * there is no separate dish array to merge. Dishes are surfaced from the
 * cross-restaurant food feed, filtered by name — the feed itself has no `q`
 * parameter.
 */
export class SearchRemoteDataSourceImpl implements SearchRemoteDataSource {
  constructor(
    private readonly _catalog: CatalogRemoteDataSource,
    private readonly _zoneId: () => string | null,
  ) {}

  async searchHome(query: string): Promise<SearchResult[]> {
    const trimmed = query.trim();
    if (trimmed.length === 0) return [];

    const results: SearchResult[] = [];

    // Without lat/lng the backend cannot return `distanceInKm`, so every
    // search hit — and the detail screen opened from one — showed no distance
    // while the same restaurant on Home showed a real one.
    // The delivery address, not the phone — search results are ordered from,
    // so they have to be judged against where the food is going.
    const here = UserLocation.discoveryPoint;
    const [byName, byDish] = await Promise.all([
      this._catalog.search(trimmed, { zoneId: this._zoneId(), lat: here?.lat, lng: here?.lng }),
      // Unified search wants the exact phrase, so "chicken biryani" found
      // nothing next to "Chicken Dum Biryani". This one matches every word,
      // and only lists restaurants with such a dish available right now.
      trimmed.length < 2
        ? Promise.resolve([] as RestaurantModel[])
        : this._catalog.dishRestaurants(trimmed, { lat: here?.lat, lng: here?.lng }).catch(() => [] as RestaurantModel[]),
    ]);
    const seen = new Set<string>();
    const restaurants = [...byName, ...byDish].filter((r) => !seen.has(r.id) && seen.add(r.id) != null);
    for (const r of restaurants) {
      results.push(
        new SearchResult({
          id: r.id,
          title: r.name,
          subtitle: r.tags.length === 0 ? r.deliveryTime : r.tags.join(', '),
          imageUrl: r.imageUrl,
          type: SearchResultType.restaurant,
          rating: r.rating,
          reviewCount: r.reviewCount,
          deliveryTime: r.deliveryTime,
          rawItem: r,
        }),
      );
    }

    results.push(...(await this._dishMatches(trimmed)));
    return results;
  }

  async searchStore99(query: string): Promise<SearchResult[]> {
    const trimmed = query.trim();
    if (trimmed.length === 0) return [];
    return this._dishMatches(trimmed, { promo: 'switch99', type: SearchResultType.store99 });
  }

  private async _dishMatches(
    query: string,
    { promo, type = SearchResultType.food }: { promo?: string | null; type?: SearchResultType } = {},
  ): Promise<SearchResult[]> {
    const lower = query.toLowerCase();
    const words = lower.split(/\s+/).filter(Boolean);
    // Every word in the name ("chicken biryani" -> "Chicken Dum Biryani"), or
    // the whole phrase in the description. One word alone is never enough, so
    // "chicken biryani" does not bring back chicken tikka.
    const matches = (f: FoodModel) => {
      const name = f.name.toLowerCase();
      // A category tap searches the category's name ("fresh category"), which
      // only the dish's categoryName carries.
      return (
        words.every((w) => name.includes(w)) ||
        f.description.toLowerCase().includes(lower) ||
        f.categoryName.trim().toLowerCase() === lower
      );
    };

    // Searched across the whole catalogue, deliberately unscoped by zone, to
    // match what restaurant search already does — it returns out-of-zone
    // restaurants (Jaipur, Banda) and the app lets you order from them.
    //
    // Zone-scoping only the dishes made the two halves disagree: "paneer"
    // listed dgvb in restaurants but not its paneer, because dgvb has no zoneId
    // set and so is missing from every zoned feed. Filtering the zone in one
    // half and not the other hides items that are genuinely orderable.
    const foods = (await this._catalog.getPublicFoods({ promo })).filter(matches);

    return foods.map(
      (f) =>
        new SearchResult({
          id: f.id,
          title: f.name,
          subtitle: f.description,
          imageUrl: f.imageUrl,
          type,
          price: f.price,
          originalPrice: f.originalPrice,
          rating: f.rating,
          reviewCount: f.reviewCount,
          isVeg: f.isVeg,
          restaurantId: f.restaurantId,
          deliveryTime: f.deliveryTime,
          rawItem: f,
        }),
    );
  }
}
