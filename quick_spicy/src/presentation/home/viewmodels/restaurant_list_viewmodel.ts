import { hiddenRestaurantsProvider } from '../../restaurant/viewmodels/hidden_restaurants';
import { Notifier, NotifierProvider } from '../../../core/state/riverpod';
import { Failure } from '../../../core/error/failures';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import { catalogRemoteDataSourceProvider } from '../../../di/catalog_providers';
import { UserLocation, deliveryPointProvider, userLocationProvider, type LatLng } from './user_location_provider';
import { currentZoneIdProvider } from './zone_viewmodel';
import { withTimeout } from './home_viewmodel';

/**
 * Paginated restaurant feed for infinite-scroll listings.
 *
 * `GET /food/restaurant/restaurants` returns `{ restaurants, total, page,
 * limit }` — a flat envelope, unlike orders (`meta`) and notifications
 * (`pagination`). `hasMore` is derived from `total`.
 */
export class RestaurantListState {
  readonly restaurants: RestaurantModel[];
  readonly isLoading: boolean;
  readonly isLoadingMore: boolean;
  readonly error: string | null;
  readonly page: number;
  readonly hasMore: boolean;

  constructor(
    p: {
      restaurants?: RestaurantModel[];
      isLoading?: boolean;
      isLoadingMore?: boolean;
      error?: string | null;
      page?: number;
      hasMore?: boolean;
    } = {},
  ) {
    this.restaurants = p.restaurants ?? [];
    this.isLoading = p.isLoading ?? false;
    this.isLoadingMore = p.isLoadingMore ?? false;
    this.error = p.error ?? null;
    this.page = p.page ?? 1;
    this.hasMore = p.hasMore ?? true;
  }

  get isEmpty(): boolean {
    return this.restaurants.length === 0 && !this.isLoading && this.error == null;
  }

  /** True when the first page failed — the screen shows a retry instead of an empty list. */
  get hasFailedInitialLoad(): boolean {
    return this.error != null && this.restaurants.length === 0;
  }

  copyWith(p: {
    restaurants?: RestaurantModel[];
    isLoading?: boolean;
    isLoadingMore?: boolean;
    error?: string | null;
    page?: number;
    hasMore?: boolean;
    clearError?: boolean;
  }): RestaurantListState {
    return new RestaurantListState({
      restaurants: p.restaurants ?? this.restaurants,
      isLoading: p.isLoading ?? this.isLoading,
      isLoadingMore: p.isLoadingMore ?? this.isLoadingMore,
      error: p.clearError ? null : (p.error ?? this.error),
      page: p.page ?? this.page,
      hasMore: p.hasMore ?? this.hasMore,
    });
  }
}

export class RestaurantListViewModel extends Notifier<RestaurantListState> {
  private static readonly _pageSize = 20;

  /** The newest first page; answers asked for before it belong to another place. */
  private _run = 0;

  build(): RestaurantListState {
    // Reload when the customer's location first arrives or changes. The first
    // load can go out before it is known, and without lat/lng the server
    // cannot apply delivery radius or distance.
    this.ref.listen(deliveryPointProvider, (previous, next) => {
      if (next != null && previous !== next) void this.refresh();
    });
    // A restaurant hidden from its info page must leave this list too.
    this.ref.listen(hiddenRestaurantsProvider, (previous, next) => {
      if (previous !== next) void this.refresh();
    });
    // After build returns — refresh() reads `state` first, which does not
    // exist yet inside build.
    queueMicrotask(() => void this.refresh());
    return new RestaurantListState({ isLoading: true });
  }

  /**
   * The customer's position for this request. Waits briefly for the first
   * lookup instead of sending none: the answer is usually instant (last known
   * position), and a request without it shows restaurants that cannot deliver.
   */
  private async _point(): Promise<LatLng | null> {
    // A picked address needs no GPS wait — it is already a point.
    const picked = this.ref.read(deliveryPointProvider);
    if (UserLocation.selectedAddressPoint != null) return picked;
    try {
      await withTimeout(this.ref.read(userLocationProvider.future), 4000);
    } catch {
      // ignore
    }
    return this.ref.read(deliveryPointProvider);
  }

  /** Pull-to-refresh and first load. */
  async refresh(): Promise<void> {
    const run = ++this._run;
    this.state = this.state.copyWith({ isLoading: true, isLoadingMore: false, clearError: true });
    try {
      const point = await this._point();
      const items = await this.ref.read(catalogRemoteDataSourceProvider).getRestaurants({
        zoneId: null, // by range, not zone — see restaurant_providers
        lat: point?.lat,
        lng: point?.lng,
        page: 1,
        limit: RestaurantListViewModel._pageSize,
      });
      if (run !== this._run) return;
      this.state = new RestaurantListState({
        restaurants: items,
        page: 1,
        hasMore: items.length >= RestaurantListViewModel._pageSize,
      });
    } catch (f) {
      if (run !== this._run) return;
      if (f instanceof Failure) {
        this.state = this.state.copyWith({ isLoading: false, error: f.message });
      } else {
        this.state = this.state.copyWith({ isLoading: false, error: 'Could not load restaurants.' });
      }
    }
  }

  /** Infinite scroll. Re-entrant calls and end-of-list are no-ops. */
  async loadMore(): Promise<void> {
    if (this.state.isLoadingMore || !this.state.hasMore || this.state.isLoading) return;
    this.state = this.state.copyWith({ isLoadingMore: true, clearError: true });
    const next = this.state.page + 1;
    const run = this._run;
    try {
      const point = await this._point();
      const items = await this.ref.read(catalogRemoteDataSourceProvider).getRestaurants({
        zoneId: null, // by range, not zone — see restaurant_providers
        lat: point?.lat,
        lng: point?.lng,
        page: next,
        limit: RestaurantListViewModel._pageSize,
      });
      if (run !== this._run) return;
      this.state = this.state.copyWith({
        restaurants: [...this.state.restaurants, ...items],
        page: next,
        hasMore: items.length >= RestaurantListViewModel._pageSize,
        isLoadingMore: false,
      });
    } catch (f) {
      if (run !== this._run) return;
      if (f instanceof Failure) {
        this.state = this.state.copyWith({ isLoadingMore: false, error: f.message });
      } else {
        this.state = this.state.copyWith({ isLoadingMore: false, error: 'Could not load more.' });
      }
    }
  }

  /**
   * Retry after a failed page — same as loading the next page, but clears the
   * error first so the retry affordance disappears immediately.
   */
  retry(): Promise<void> {
    this.state = this.state.copyWith({ clearError: true });
    return this.state.restaurants.length === 0 ? this.refresh() : this.loadMore();
  }
}

export const restaurantListProvider = NotifierProvider<RestaurantListViewModel, RestaurantListState>(
  () => new RestaurantListViewModel(),
);
