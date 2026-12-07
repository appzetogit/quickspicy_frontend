import { ApiPaths } from '../../core/config/api_config';
import { ApiClient } from '../../core/network/api_client';
import { FoodModel } from '../models/food_model';
import { RestaurantModel } from '../models/restaurant_model';

function isMap(v: unknown): v is Record<string, any> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

function asList(v: unknown): unknown[] | null {
  return Array.isArray(v) ? v : null;
}

export class FavoritesResponse {
  readonly restaurantIds: Set<string>;
  readonly foodIds: Set<string>;
  readonly restaurants: RestaurantModel[];
  readonly foods: FoodModel[];

  constructor(
    p: {
      restaurantIds?: Set<string>;
      foodIds?: Set<string>;
      restaurants?: RestaurantModel[];
      foods?: FoodModel[];
    } = {},
  ) {
    this.restaurantIds = p.restaurantIds ?? new Set();
    this.foodIds = p.foodIds ?? new Set();
    this.restaurants = p.restaurants ?? [];
    this.foods = p.foods ?? [];
  }
}

const fmtSet = (s: Set<string>) => `{${[...s].join(', ')}}`;

/** Remote transport for favorites operations under `/food/user/favorites`. */
export class FavoritesRemoteDataSource {
  constructor(private readonly _client: ApiClient) {}

  async getFavorites(): Promise<FavoritesResponse> {
    const endpoint = ApiPaths.favorites;
    console.log(`[FAVORITE] [API Request] GET ${endpoint}`);

    try {
      // No offline cache: on any error it answered with the copy from before the
      // last add/remove, which then overwrote the server's list (QA 167).
      const res = await this._client.get<any>(endpoint);
      console.log(`[FAVORITE] [API Response Status 200] GET ${endpoint} | Raw Body: ${JSON.stringify(res)}`);

      let data: Record<string, any> = {};
      if (isMap(res)) {
        data = res;
      }

      const favorites = isMap(data['favorites']) ? data['favorites'] : null;
      const rawRIds = asList(data['restaurantIds']) ?? asList(favorites?.['restaurantIds']) ?? [];
      const rawFIds =
        asList(data['foodIds']) ?? asList(data['favoriteFoodIds']) ?? asList(favorites?.['foodIds']) ?? [];

      const rListRaw = asList(data['restaurants']) ?? asList(data['favoriteRestaurants']) ?? [];
      const fListRaw = asList(data['foods']) ?? asList(data['favoriteFoods']) ?? [];

      const rList = rListRaw.filter(isMap).map((e) => RestaurantModel.fromApi(e));

      const fList = fListRaw
        .filter(isMap)
        .filter((e) => FoodModel.isListed(e))
        .map((e) => FoodModel.fromApi(e));

      const rIds = new Set<string>([...rawRIds.map((e) => `${e}`), ...rList.map((r) => r.id)]);

      const fIds = new Set<string>([...rawFIds.map((e) => `${e}`), ...fList.map((f) => f.id)]);

      const response = new FavoritesResponse({
        restaurantIds: rIds,
        foodIds: fIds,
        restaurants: rList,
        foods: fList,
      });

      console.log(
        `[FAVORITE] [Parsed Model] Restaurant IDs (${response.restaurantIds.size}): ${fmtSet(response.restaurantIds)} | Food IDs (${response.foodIds.size}): ${fmtSet(response.foodIds)}`,
      );

      return response;
    } catch (e) {
      console.log(`[FAVORITE] [API Error] GET ${endpoint} Exception: ${e}\n${(e as Error)?.stack ?? ''}`);
      // Must throw, not return an empty response. An empty response is
      // indistinguishable from "this user has no favourites", so the caller
      // wrote those empty lists over the cached ids and pushed an empty state
      // into the UI — one failed refresh (expired token, flaky network) and
      // every saved favourite disappeared from the app.
      throw e;
    }
  }

  async toggleFavoriteRestaurant(restaurantId: string, isFavorite: boolean): Promise<boolean> {
    const endpoint = `${ApiPaths.favoriteRestaurants}/${restaurantId}`;
    const action = isFavorite ? 'POST' : 'DELETE';
    console.log(
      `[FAVORITE] [API Request] Entity: Restaurant | ID: ${restaurantId} | Action: ${action} | Endpoint: ${endpoint}`,
    );

    try {
      let res: any;
      if (isFavorite) {
        res = await this._client.post<any>(endpoint);
      } else {
        res = await this._client.delete<any>(endpoint);
      }
      console.log(`[FAVORITE] [API Response Status 200] ${action} ${endpoint} | Body: ${JSON.stringify(res)}`);
      return true;
    } catch (e) {
      console.log(`[FAVORITE] [API Error] ${action} ${endpoint} Exception: ${e}\n${(e as Error)?.stack ?? ''}`);
      throw e;
    }
  }

  async toggleFavoriteFood(foodId: string, isFavorite: boolean): Promise<boolean> {
    const endpoint = `${ApiPaths.favoriteFoods}/${foodId}`;
    const action = isFavorite ? 'POST' : 'DELETE';
    console.log(
      `[FAVORITE] [API Request] Entity: Food/Product | ID: ${foodId} | Action: ${action} | Endpoint: ${endpoint}`,
    );

    try {
      let res: any;
      if (isFavorite) {
        res = await this._client.post<any>(endpoint);
      } else {
        res = await this._client.delete<any>(endpoint);
      }
      console.log(`[FAVORITE] [API Response Status 200] ${action} ${endpoint} | Body: ${JSON.stringify(res)}`);
      return true;
    } catch (e) {
      console.log(`[FAVORITE] [API Error] ${action} ${endpoint} Exception: ${e}\n${(e as Error)?.stack ?? ''}`);
      throw e;
    }
  }
}
