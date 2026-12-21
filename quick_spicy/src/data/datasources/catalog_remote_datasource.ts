import { ApiConfig, ApiPaths } from '../../core/config/api_config';
import { UserLocation } from '../../presentation/home/viewmodels/user_location_provider';
import type { ApiClient } from '../../core/network/api_client';
import { Deliverability, type DeliverabilityPoint } from '../../core/state/deliverability';
import { OpenStatus } from '../../core/state/open_status';
import { CategoryModel } from '../models/category_model';
import { FoodModel } from '../models/food_model';
import { FoodAddon } from '../models/food_variant';
import { PromoBannerModel } from '../models/promo_banner_model';
import { RestaurantModel } from '../models/restaurant_model';
import { ZoneModel } from '../models/zone_model';

function isMap(v: unknown): v is Record<string, any> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

function listOf(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function toInt(v: unknown): number | null {
  return typeof v === 'number' ? Math.trunc(v) : null;
}

/**
 * Transport for every public discovery endpoint: zones, banners, categories,
 * restaurants, menus, the cross-restaurant food feed, offers and search.
 *
 * All of these are unauthenticated; the client still attaches a Bearer token
 * when one exists, which the offers endpoint uses to personalise results.
 */
export class CatalogRemoteDataSource {
  /**
   * Restaurants the customer hid. Dropped from every listing here — the
   * restaurant list, search and the dish feeds — so no screen has to
   * remember to; a hidden restaurant's own page and menu still open.
   */
  private readonly _hidden: Set<string>;

  constructor(
    private readonly _client: ApiClient,
    _hidden: Set<string> = new Set(),
  ) {
    this._hidden = _hidden;
  }

  /**
   * Discovery content (banners, categories, restaurants, menus, feed) changes
   * at most every few minutes, so it's safe to serve a short-lived cached
   * copy instead of hitting the network on every screen visit.
   */
  private static readonly _cacheTtl = 3 * 60 * 1000;

  // ------------------------------------------------------------------ zones

  async detectZone({ lat, lng }: { lat: number; lng: number }): Promise<ZoneModel> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.zoneDetect, {
      query: { lat, lng },
      auth: false,
    });
    return ZoneModel.fromApi(data);
  }

  // ----------------------------------------------------------------- home

  /**
   * `GET /food/hero-banners/public` → `{ banners }`.
   * Returned as image URLs because a banner renders as image + label,
   * which is exactly what the existing carousels consume.
   */
  async getHeroBannerImages(): Promise<string[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.heroBanners, {
      auth: false,
      cacheTtl: CatalogRemoteDataSource._cacheTtl,
    });
    return listOf(data['banners'])
      .filter(isMap)
      .map((b) => ApiConfig.resolveMedia((b['imageUrl'] as string | null | undefined) ?? null))
      .filter((url) => url.length > 0);
  }

  /**
   * `GET /food/hero-banners/public` as full models — the home header needs
   * each banner's title and link, not only its image.
   */
  async getHeroBanners(): Promise<PromoBannerModel[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.heroBanners, {
      auth: false,
      cacheTtl: CatalogRemoteDataSource._cacheTtl,
    });
    return listOf(data['banners'])
      .filter(isMap)
      .map((b) => PromoBannerModel.fromApi(b))
      .filter((b) => b.imageUrl.length > 0);
  }

  /**
   * Admin-managed promo banners for the home carousel.
   *
   * Banners without a usable image are dropped here rather than in the widget:
   * an empty slide is worse than a shorter carousel, and the page-count dots
   * would otherwise be wrong.
   */
  async getPromoBanners({
    zoneId,
    placement = 'home',
  }: { zoneId?: string | null; placement?: string } = {}): Promise<PromoBannerModel[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.promoBanners, {
      query: { zoneId, placement },
      auth: false,
      cacheTtl: CatalogRemoteDataSource._cacheTtl,
    });
    return listOf(data['banners'])
      .filter(isMap)
      .map((b) => PromoBannerModel.fromApi(b))
      .filter((b) => b.imageUrl.length > 0);
  }

  /**
   * Admin-managed deal cards ("Items under ₹X" etc.) for the home screen's
   * deals row — same shape and CMS as [getPromoBanners].
   */
  async getDealBanners({ zoneId }: { zoneId?: string | null } = {}): Promise<PromoBannerModel[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.dealBanners, {
      query: { zoneId },
      auth: false,
      cacheTtl: CatalogRemoteDataSource._cacheTtl,
    });
    return listOf(data['banners'])
      .filter(isMap)
      .map((b) => PromoBannerModel.fromApi(b))
      .filter((b) => b.imageUrl.length > 0);
  }

  /**
   * "Promotions Management → Offer Banners" — a CMS separate from the hero
   * banners above. Same shape, so it reuses [PromoBannerModel]/[fromApi]:
   * the backend has already filtered to live banners in display order.
   *
   * [zoneId] scopes the result to that delivery zone plus the banners meant
   * for every zone; omitted (no address chosen yet) returns the
   * every-zone banners only. Never errors on an unknown zone.
   */
  async getOfferBanners({ zoneId }: { zoneId?: string | null } = {}): Promise<PromoBannerModel[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.offerBanners, {
      query: { zoneId },
      auth: false,
      cacheTtl: CatalogRemoteDataSource._cacheTtl,
    });
    return listOf(data['banners'])
      .filter(isMap)
      .map((b) => PromoBannerModel.fromApi(b))
      .filter((b) => b.imageUrl.length > 0);
  }

  private _deduplicateCategories(list: CategoryModel[]): CategoryModel[] {
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const result: CategoryModel[] = [];
    for (const cat of list) {
      const idKey = cat.id.trim();
      const nameKey = cat.name.trim().toLowerCase();
      if (idKey.length > 0 && seenIds.has(idKey)) continue;
      if (nameKey.length > 0 && seenNames.has(nameKey)) continue;
      if (idKey.length > 0) seenIds.add(idKey);
      if (nameKey.length > 0) seenNames.add(nameKey);
      result.push(cat);
    }
    return result;
  }

  async getExploreIcons(): Promise<CategoryModel[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.exploreIcons, {
      auth: false,
      cacheTtl: CatalogRemoteDataSource._cacheTtl,
    });
    const raw = listOf(data['items'])
      .filter(isMap)
      .map((e) => CategoryModel.fromApi(e));
    return this._deduplicateCategories(raw);
  }

  async getCategories({
    zoneId,
    onCache,
  }: {
    zoneId?: string | null;
    onCache?: ((list: CategoryModel[]) => void) | null;
  } = {}): Promise<CategoryModel[]> {
    const parse = (data: Record<string, any>): CategoryModel[] => {
      const raw = listOf(data['categories'])
        .filter(isMap)
        .map((e) => CategoryModel.fromApi(e));
      return this._deduplicateCategories(raw);
    };

    // The server lists a category only when a restaurant serving this point
    // has an orderable dish in it; with just the zone it listed all of them.
    const here = CatalogRemoteDataSource._lastKnownPoint;
    const data = await this._client.get<Record<string, any>>(ApiPaths.categories, {
      query: { zoneId, lat: here?.lat, lng: here?.lng },
      auth: false,
      cacheTtl: CatalogRemoteDataSource._cacheTtl,
      onCache: onCache == null ? undefined : (cached: Record<string, any>) => onCache(parse(cached)),
    });
    return parse(data);
  }

  /**
   * The customer's last known position, sent with every restaurant and dish
   * listing that does not pass its own.
   *
   * The server hides restaurants outside their delivery radius only when it
   * knows where the customer is. Several lists sent just a zone, so they
   * showed restaurants the customer could not order from and only checkout
   * refused them. Defaulting it here covers every caller, including ones
   * added later. Null when location is off: the server then shows the zone
   * unfiltered, as before.
   */
  private static get _lastKnownPoint(): { lat: number; lng: number } | null {
    return UserLocation.discoveryPoint ?? null;
  }

  /**
   * A restaurant from the server's answer for [point]. Whether it delivers
   * there, and whether it is open, is noted, so the cart refuses it wherever
   * Add is tapped. [live] is false for a saved copy: its open flag is old news.
   */
  private static _restaurantAt(
    json: Record<string, any>,
    point: { lat?: number | null; lng?: number | null } | null | undefined,
    live = true,
  ): RestaurantModel {
    const model = RestaurantModel.fromApi(json);
    const at: DeliverabilityPoint | null =
      point?.lat != null && point?.lng != null ? { lat: point.lat, lng: point.lng } : null;
    if (json['isDeliverable'] != null) Deliverability.note(model.id, model.isDeliverable, model.notDeliverableReason, at);
    if (live && typeof json['isOpenNow'] === 'boolean') {
      OpenStatus.note(model.id, json['isOpenNow'], { name: model.name, opensLabel: model.opensLabel });
    }
    return model;
  }

  // ---------------------------------------------------------- restaurants

  async getRestaurants({
    zoneId,
    lat,
    lng,
    radiusKm,
    cuisine,
    sortBy,
    page = 1,
    limit = 50,
    onCache,
  }: {
    zoneId?: string | null;
    lat?: number | null;
    lng?: number | null;
    radiusKm?: number | null;
    cuisine?: string | null;
    sortBy?: string | null;
    page?: number;
    limit?: number;
    onCache?: ((list: RestaurantModel[]) => void) | null;
  } = {}): Promise<RestaurantModel[]> {
    const here = CatalogRemoteDataSource._lastKnownPoint;
    const point = lat != null && lng != null ? { lat, lng } : here;
    const parse = (data: Record<string, any>, live: boolean): RestaurantModel[] =>
      CatalogRemoteDataSource.sortOpenFirst(
        listOf(data['restaurants'])
          .filter(isMap)
          .map((e) => CatalogRemoteDataSource._restaurantAt(e, point, live))
          .filter((r) => !this._hidden.has(r.id)),
        { byDistance: true },
      );

    const data = await this._client.get<Record<string, any>>(ApiPaths.restaurants, {
      query: {
        page,
        limit,
        zoneId,
        lat: point?.lat,
        lng: point?.lng,
        radiusKm,
        cuisine,
        sortBy,
        // Also the zone's restaurants that cannot deliver here, flagged
        // isDeliverable: false and shown greyed out after the rest.
        includeOutOfRange: 'true',
      },
      auth: false,
      cacheTtl: CatalogRemoteDataSource._cacheTtl,
      onCache: onCache == null ? undefined : (cached: Record<string, any>) => onCache(parse(cached, false)),
    });
    return parse(data, true);
  }

  async getRestaurantById(id: string): Promise<RestaurantModel | null> {
    const point = CatalogRemoteDataSource._lastKnownPoint;
    const r = await this.getRestaurantDetail(id);
    return r == null ? null : CatalogRemoteDataSource._restaurantAt(r, point);
  }

  /**
   * `GET /restaurants/:id` as sent — for the info screen, which shows fields
   * (timings per day, address, licences) the list model does not carry.
   */
  async getRestaurantDetail(id: string): Promise<Record<string, any> | null> {
    // Banners link restaurants by name ("zinger-madness-…"), and the server
    // only finds them by id — so the banner opened "currently unavailable".
    // Look the name up first, then fetch by the id it resolves to.
    const key = CatalogRemoteDataSource._isObjectId(id) ? id : ((await this._idForSlug(id)) ?? id);
    // With the customer's point the server says whether it delivers there.
    const here = CatalogRemoteDataSource._lastKnownPoint;
    const data = await this._client.get<Record<string, any>>(ApiPaths.restaurantById(key), {
      query: here == null ? undefined : { lat: here.lat, lng: here.lng },
      auth: false,
      cacheTtl: CatalogRemoteDataSource._cacheTtl,
    });
    const r = data['restaurant'];
    return isMap(r) ? r : null;
  }

  /**
   * Online restaurants before offline ones — the live server returns them
   * newest-added first, so a closed one sat between open ones. With
   * [byDistance] the nearest come first within each group (listings);
   * without it the server's order is kept (search relevance).
   */
  static sortOpenFirst(list: RestaurantModel[], { byDistance = false }: { byDistance?: boolean } = {}): RestaurantModel[] {
    const indexed = list.map((value, key) => ({ key, value }));
    indexed.sort((a, b) => {
      // Restaurants that deliver here always come before the ones too far away.
      const reach = (b.value.isDeliverable ? 1 : 0) - (a.value.isDeliverable ? 1 : 0);
      if (reach !== 0) return reach;
      const open = (b.value.isOpen ? 1 : 0) - (a.value.isOpen ? 1 : 0);
      if (open !== 0) return open;
      if (byDistance) {
        const da = a.value.distanceKm ?? Infinity;
        const db = b.value.distanceKm ?? Infinity;
        const d = da < db ? -1 : da > db ? 1 : 0;
        if (d !== 0) return d;
      }
      return a.key - b.key; // stable
    });
    return indexed.map((e) => e.value);
  }

  private static _isObjectId(v: string): boolean {
    return /^[0-9a-fA-F]{24}$/.test(v);
  }

  private static _slug(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  /** The id of the restaurant whose name slugs to [slug], found via search. */
  private async _idForSlug(slug: string): Promise<string | null> {
    const target = CatalogRemoteDataSource._slug(slug);
    const match = (list: RestaurantModel[]): string | null => {
      for (const r of list) {
        if (CatalogRemoteDataSource._slug(r.name) === target) return r.id;
      }
      return null;
    };

    // The nearby list first — a banner advertises a restaurant in this
    // area — then a search on the name's first word, since the server's
    // search matches literal text and a full slug ("a-b-c") never matches a
    // name written "A - B C".
    try {
      const near = await this.getRestaurants({
        lat: CatalogRemoteDataSource._lastKnownPoint?.lat,
        lng: CatalogRemoteDataSource._lastKnownPoint?.lng,
        limit: 100,
      });
      const id = match(near);
      if (id != null) return id;
    } catch (_) {}
    try {
      const word = target.split('-').find((w) => w.length > 1) ?? target;
      return match(
        await this.search(word, {
          lat: CatalogRemoteDataSource._lastKnownPoint?.lat,
          lng: CatalogRemoteDataSource._lastKnownPoint?.lng,
          limit: 50,
        }),
      );
    } catch (_) {
      return null;
    }
  }

  /**
   * `GET /restaurants/:id/menu` — flattened to the item list the menu screen
   * consumes. Section grouping is derived client-side from `categoryName`,
   * which every item carries.
   */
  async getRestaurantMenu(restaurantId: string): Promise<FoodModel[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.restaurantMenu(restaurantId), {
      auth: false,
      cacheTtl: CatalogRemoteDataSource._cacheTtl,
    });
    const menu = data['menu'];
    if (!isMap(menu)) return [];

    const items: FoodModel[] = [];
    for (const section of listOf(menu['sections'])) {
      if (!isMap(section)) continue;
      const categoryImage = section['image'] != null ? `${section['image']}` : null;
      for (const item of listOf(section['items'])) {
        if (isMap(item) && FoodModel.isListed(item)) {
          items.push(FoodModel.fromApi(item, { restaurantId, categoryImage }));
        }
      }
    }
    return items;
  }

  /** Cross-restaurant dish feed. `promo` accepts `switch99` / `under-250`. */
  async getPublicFoods({
    zoneId,
    categorySlug,
    promo,
    lat,
    lng,
    limit = 200,
    onCache,
  }: {
    zoneId?: string | null;
    categorySlug?: string | null;
    promo?: string | null;
    lat?: number | null;
    lng?: number | null;
    limit?: number;
    onCache?: ((list: FoodModel[]) => void) | null;
  } = {}): Promise<FoodModel[]> {
    const parse = (data: Record<string, any>): FoodModel[] =>
      listOf(data['foods'])
        .filter(isMap)
        .filter((e) => FoodModel.isListed(e))
        .map((e) => FoodModel.fromApi(e))
        .filter((f) => !this._hidden.has(f.restaurantId));

    const data = await this._client.get<Record<string, any>>(ApiPaths.publicFoods, {
      query: {
        limit,
        zoneId,
        categorySlug,
        promo,
        lat: lat ?? CatalogRemoteDataSource._lastKnownPoint?.lat,
        lng: lng ?? CatalogRemoteDataSource._lastKnownPoint?.lng,
      },
      auth: false,
      cacheTtl: CatalogRemoteDataSource._cacheTtl,
      onCache: onCache == null ? undefined : (cached: Record<string, any>) => onCache(parse(cached)),
    });
    return parse(data);
  }

  /** `GET /restaurants/:id/reviews` → `{ reviews, meta }`, newest first. */
  async getReviews(
    restaurantId: string,
    { page = 1 }: { page?: number } = {},
  ): Promise<{ reviews: Record<string, any>[]; total: number; average: number }> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.restaurantReviews(restaurantId), {
      query: { page, limit: 50 },
      auth: false,
    });
    const meta: Record<string, any> = isMap(data['meta']) ? data['meta'] : {};
    return {
      reviews: listOf(data['reviews']).filter(isMap),
      total: toInt(meta['total']) ?? 0,
      average: typeof meta['average'] === 'number' ? meta['average'] : 0,
    };
  }

  /**
   * `GET /restaurants/:id/addons` → `{ addons }`.
   *
   * Add-ons are restaurant-scoped, not per-dish: the same list applies to
   * every item on that menu. Only approved + available ones are returned.
   */
  async getAddons(restaurantId: string): Promise<FoodAddon[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.restaurantAddons(restaurantId), {
      auth: false,
    });
    return listOf(data['addons'])
      .filter(isMap)
      .map((e) => FoodAddon.fromApi(e))
      .filter((a) => a.name.length > 0);
  }

  // --------------------------------------------------------------- search

  async search(
    query: string,
    {
      zoneId,
      lat,
      lng,
      page = 1,
      limit = 20,
    }: { zoneId?: string | null; lat?: number | null; lng?: number | null; page?: number; limit?: number } = {},
  ): Promise<RestaurantModel[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.searchUnified, {
      query: {
        q: query,
        zoneId,
        lat,
        lng,
        page,
        limit,
        includeOutOfRange: 'true',
      },
      auth: false,
    });
    return CatalogRemoteDataSource.sortOpenFirst(
      listOf(data['restaurants'])
        .filter(isMap)
        .map((e) => CatalogRemoteDataSource._restaurantAt(e, { lat, lng }))
        .filter((r) => !this._hidden.has(r.id)),
    );
  }

  /**
   * Type-ahead for the search box. `seeAll` is null when no open restaurant in
   * reach serves a matching dish; `noResults` when nothing at all matches.
   */
  async suggest(
    query: string,
    { lat, lng }: { lat?: number | null; lng?: number | null } = {},
  ): Promise<SearchSuggestions> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.searchSuggest, {
      query: { q: query, lat, lng },
      auth: false,
    });
    const seeAll = isMap(data['seeAll']) ? data['seeAll'] : null;
    return {
      seeAll:
        seeAll == null
          ? null
          : { label: `${seeAll['label'] ?? ''}`, query: `${seeAll['query'] ?? query}`, restaurantCount: Number(seeAll['restaurantCount']) || 0 },
      varieties: listOf(data['varieties'])
        .filter(isMap)
        .map((v) => ({
          name: `${v['name'] ?? ''}`,
          query: `${v['nameEn'] ?? v['name'] ?? ''}`,
          restaurantCount: Number(v['restaurantCount']) || 0,
          foodType: `${v['foodType'] ?? ''}`,
        }))
        .filter((v) => v.query.length > 0),
      noResults: data['noResults'] === true,
    };
  }

  /**
   * Restaurants that serve at least one available dish matching every word of
   * [query], open now and in reach of lat/lng (the server's default).
   */
  async dishRestaurants(
    query: string,
    { lat, lng, limit = 50 }: { lat?: number | null; lng?: number | null; limit?: number } = {},
  ): Promise<RestaurantModel[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.searchDishRestaurants, {
      query: { q: query, lat, lng, limit, includeOutOfRange: 'true' },
      auth: false,
    });
    return listOf(data['restaurants'])
      .filter(isMap)
      .map((e) => CatalogRemoteDataSource._restaurantAt(e, { lat, lng }))
      .filter((r) => !this._hidden.has(r.id));
  }

  /**
   * Restaurants in reach with an available dish in admin category [categoryId].
   * Matches on the dish's categoryId, so zone-scoped categories whose name
   * appears in no restaurant tag still list their restaurants.
   */
  async categoryRestaurants(
    categoryId: string,
    { lat, lng }: { lat?: number | null; lng?: number | null } = {},
  ): Promise<RestaurantModel[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.searchDishes, {
      query: { categoryId, lat, lng, limit: 50, openOnly: 'false', includeOutOfRange: 'true' },
      auth: false,
    });
    const cards = new Map<string, RestaurantModel>();
    for (const item of listOf(data['items']).filter(isMap)) {
      const r = item['restaurant'];
      if (!isMap(r)) continue;
      const model = CatalogRemoteDataSource._restaurantAt(r, { lat, lng });
      if (model.id && !cards.has(model.id) && !this._hidden.has(model.id)) cards.set(model.id, model);
    }
    return [...cards.values()];
  }

  // --------------------------------------------------------------- offers

  /**
   * Raw offer maps — the backend prebuilds `headline` and `conditions`, so the
   * UI renders those verbatim rather than composing its own wording.
   * Sending the Bearer token (default) filters out coupons the user has
   * exhausted.
   *
   * Deliberately never sends `subtotal`: it makes the server hide every offer
   * whose minimum the cart hasn't reached, which are exactly the ones worth
   * showing. Eligibility is decided at `/orders/calculate`, not here.
   *
   * Time-limited coupons drop out of this list outside their hours, so callers
   * must fetch on open rather than caching across the day.
   */
  async getOffers({ restaurantId }: { restaurantId?: string | null } = {}): Promise<Record<string, any>[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.offers, {
      query: { restaurantId },
    });
    return listOf(data['allOffers']).filter(isMap);
  }
}

export interface SearchSuggestions {
  seeAll: { label: string; query: string; restaurantCount: number } | null;
  varieties: { name: string; query: string; restaurantCount: number; foodType: string }[];
  noResults: boolean;
}
