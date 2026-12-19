import { AsyncData, AsyncError, AsyncLoading, AsyncValue, Notifier, NotifierProvider, Provider } from '../../../core/state/riverpod';
import { restaurantRepositoryProvider } from '../../../di/restaurant_providers';
import { UserLocation, deliveryPointProvider, userLocationProvider } from './user_location_provider';
import { zoneViewModelProvider } from './zone_viewmodel';
import type { CategoryModel } from '../../../data/models/category_model';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import type { FoodModel } from '../../../data/models/food_model';
import type { RestaurantRepository } from '../../../domain/repository/restaurant_repository';

/** Riverpod's `asyncValue.asData?.value` — the value of a data state (also while refreshing). */
export function asDataValue<T>(v: AsyncValue<T> | undefined | null): T | undefined {
  if (v == null || !v.hasValue || v.hasError) return undefined;
  return v.value as T;
}

export class HomeState {
  readonly categories: AsyncValue<CategoryModel[]>;
  readonly popularFoods: AsyncValue<FoodModel[]>;
  readonly bestOffers: AsyncValue<FoodModel[]>;
  readonly nearbyRestaurants: AsyncValue<RestaurantModel[]>;

  constructor(p: {
    categories: AsyncValue<CategoryModel[]>;
    popularFoods: AsyncValue<FoodModel[]>;
    bestOffers: AsyncValue<FoodModel[]>;
    nearbyRestaurants: AsyncValue<RestaurantModel[]>;
  }) {
    this.categories = p.categories;
    this.popularFoods = p.popularFoods;
    this.bestOffers = p.bestOffers;
    this.nearbyRestaurants = p.nearbyRestaurants;
  }

  copyWith(
    p: Partial<{
      categories: AsyncValue<CategoryModel[]>;
      popularFoods: AsyncValue<FoodModel[]>;
      bestOffers: AsyncValue<FoodModel[]>;
      nearbyRestaurants: AsyncValue<RestaurantModel[]>;
    }>,
  ): HomeState {
    return new HomeState({
      categories: p.categories ?? this.categories,
      popularFoods: p.popularFoods ?? this.popularFoods,
      bestOffers: p.bestOffers ?? this.bestOffers,
      nearbyRestaurants: p.nearbyRestaurants ?? this.nearbyRestaurants,
    });
  }
}

export class HomeViewModel extends Notifier<HomeState> {
  private _repository!: RestaurantRepository; // re-assigned on every rebuild
  /** The point the feed was last asked for, and when. */
  private _askedFor: { point: string; at: number } | null = null;
  /** The newest load; an older one's late answer is dropped. */
  private _run = 0;
  /** The point the feed on screen belongs to. */
  private _shownAt: { lat: number; lng: number } | null = null;

  private _point(): string {
    const p = UserLocation.discoveryPoint;
    return p == null ? '' : `${p.lat},${p.lng}`;
  }

  build(): HomeState {
    this._repository = this.ref.watch(restaurantRepositoryProvider);

    // Location resolves after the first frame, so the initial listing goes out
    // without lat/lng and comes back with no distance. Reload once the zone
    // (and with it the GPS fix) has landed.
    this.ref.listen(zoneViewModelProvider, (previous, next) => {
      if (
        asDataValue(previous)?.zoneId !== asDataValue(next)?.zoneId ||
        (previous instanceof AsyncLoading && next instanceof AsyncData)
      ) {
        // The zone lands just after the point that found it, and the feed goes
        // by distance, not zone: the same point needs no second load.
        const asked = this._askedFor;
        if (asked != null && asked.point !== '' && asked.point === this._point() && Date.now() - asked.at < 15000) return;
        void this.loadHomeData({ isRefresh: true });
      }
    });

    // loadHomeData waits for the location itself, so every caller — this first
    // load and every pull-to-refresh — gets the in-range list.
    // Changing the delivery address moves the whole feed: a customer ordering
    // to Indore should not be shown the restaurants around the phone. The zone
    // listener above does not cover it on its own — two addresses can share a
    // zone, or both resolve to none.
    this.ref.listen(deliveryPointProvider, (previous, next) => {
      if (previous !== next) void this.loadHomeData({ isRefresh: true });
    });

    queueMicrotask(() => void this.loadHomeData());
    return new HomeState({
      categories: new AsyncLoading(),
      popularFoods: new AsyncLoading(),
      bestOffers: new AsyncLoading(),
      nearbyRestaurants: new AsyncLoading(),
    });
  }

  async loadHomeData({ isRefresh = false }: { isRefresh?: boolean } = {}): Promise<void> {
    const run = ++this._run;
    if (!isRefresh) {
      this.state = this.state.copyWith({
        categories: new AsyncLoading(),
        popularFoods: new AsyncLoading(),
        bestOffers: new AsyncLoading(),
        nearbyRestaurants: new AsyncLoading(),
      });
    }

    // Give the first location lookup a moment (usually instant: the phone's
    // last known position). The repository reads the cached position, and a
    // request that goes out without one comes back as every restaurant in the
    // zone, with no distances.
    //
    // Capped so a slow or blocked fix cannot hold the home screen on spinners:
    // past the timeout the listing goes out unfiltered, and the zone listener
    // in build() reloads it when the fix lands.
    // A picked address is already a point and waits for nothing.
    if (UserLocation.selectedAddressPoint == null) {
      try {
        await withTimeout(this.ref.read(userLocationProvider.future), 4000);
      } catch {
        // ignore
      }
    }
    if (run !== this._run) return;

    this._askedFor = { point: this._point(), at: Date.now() };
    // Each onCache fires synchronously, right here, with whatever's still
    // cached from the last fetch — paints the screen instantly instead of a
    // spinner, and gets overwritten below once the live response lands.
    // Collected and shown together: four separate updates drew Home four times.
    const cached: Parameters<HomeState['copyWith']>[0] = {};
    const requests = Promise.all([
      this._repository.getCategories({
        onCache: (c: CategoryModel[]) => void (cached.categories = new AsyncData(c)),
      }),
      this._repository.getPopularFoods({
        onCache: (f: FoodModel[]) => void (cached.popularFoods = new AsyncData(f)),
      }),
      this._repository.getBestOffers({
        onCache: (f: FoodModel[]) => void (cached.bestOffers = new AsyncData(f)),
      }),
      this._repository.getPopularRestaurants({
        onCache: (r: RestaurantModel[]) => void (cached.nearbyRestaurants = new AsyncData(r)),
      }), // mapping popular to nearby
    ]);
    // Another town: its restaurants, or placeholders until they arrive, never
    // the last town's under the new address.
    const here = UserLocation.discoveryPoint;
    const elsewhere = here != null && this._shownAt != null && kmBetween(here, this._shownAt) > 2;
    this._shownAt = here;
    this.state = this.state.copyWith({
      ...(elsewhere
        ? {
            categories: new AsyncLoading(),
            popularFoods: new AsyncLoading(),
            bestOffers: new AsyncLoading(),
            nearbyRestaurants: new AsyncLoading(),
          }
        : null),
      ...cached,
    });

    const responses = await requests;
    if (run !== this._run) return;

    const categoriesRes = responses[0] as any;
    const popularFoodsRes = responses[1] as any;
    const bestOffersRes = responses[2] as any;
    const nearbyRes = responses[3] as any;

    this.state = this.state.copyWith({
      categories: categoriesRes.isSuccess
        ? new AsyncData(categoriesRes.data)
        : new AsyncError(categoriesRes.message, new Error().stack),
      popularFoods: popularFoodsRes.isSuccess
        ? new AsyncData(popularFoodsRes.data)
        : new AsyncError(popularFoodsRes.message, new Error().stack),
      bestOffers: bestOffersRes.isSuccess
        ? new AsyncData(bestOffersRes.data)
        : new AsyncError(bestOffersRes.message, new Error().stack),
      nearbyRestaurants: nearbyRes.isSuccess
        ? new AsyncData(nearbyRes.data)
        : new AsyncError(nearbyRes.message, new Error().stack),
    });
  }
}

export const homeViewModelProvider = NotifierProvider<HomeViewModel, HomeState>(() => new HomeViewModel());

/**
 * True only when the delivery point is in no zone and the server listed no
 * restaurant for it either. Being outside every zone is not enough: the server
 * lists restaurants by delivery radius, so one can deliver where no zone is
 * drawn (Cumbum), and hiding the feed there hid restaurants that take orders.
 */
export const nothingServedHereProvider = Provider<boolean>((ref) => {
  const zone = ref.watch(zoneViewModelProvider).value;
  const restaurants = asDataValue(ref.watch(homeViewModelProvider).nearbyRestaurants);
  return zone != null && zone.status !== 'UNKNOWN' && !zone.isInService && restaurants?.length === 0;
});

function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.sqrt(x * x + y * y) * 6371;
}

/** Dart's `future.timeout(d)` — rejects with a TimeoutException after [ms]. */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('TimeoutException')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
