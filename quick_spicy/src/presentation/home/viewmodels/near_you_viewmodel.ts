import { AsyncData, AsyncError, AsyncLoading, AsyncValue, Notifier, NotifierProvider } from '../../../core/state/riverpod';
import type { CatalogRemoteDataSource } from '../../../data/datasources/catalog_remote_datasource';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import { catalogRemoteDataSourceProvider } from '../../../di/catalog_providers';
import { locationServiceProvider } from '../../../di/location_providers';
import type { LocationService, UserLocationResult } from '../../../platform/location/location_service';

export class NearYouState {
  readonly restaurants: AsyncValue<RestaurantModel[]>;
  readonly location: UserLocationResult | null;

  constructor(p: { restaurants: AsyncValue<RestaurantModel[]>; location?: UserLocationResult | null }) {
    this.restaurants = p.restaurants;
    this.location = p.location ?? null;
  }

  copyWith(p: Partial<{ restaurants: AsyncValue<RestaurantModel[]>; location: UserLocationResult | null }>): NearYouState {
    return new NearYouState({
      restaurants: p.restaurants ?? this.restaurants,
      location: p.location ?? this.location,
    });
  }
}

export class NearYouViewModel extends Notifier<NearYouState> {
  private _locationService!: LocationService; // re-assigned on every rebuild
  private _catalogDataSource!: CatalogRemoteDataSource; // re-assigned on every rebuild

  build(): NearYouState {
    this._locationService = this.ref.watch(locationServiceProvider);
    this._catalogDataSource = this.ref.watch(catalogRemoteDataSourceProvider);
    queueMicrotask(() => void this.loadNearbyRestaurants());
    return new NearYouState({ restaurants: new AsyncLoading() });
  }

  async loadNearbyRestaurants({ isRefresh = false }: { isRefresh?: boolean } = {}): Promise<void> {
    if (!isRefresh) {
      this.state = this.state.copyWith({ restaurants: new AsyncLoading() });
    }

    try {
      // 1. Fetch current GPS location
      const locResult = await this._locationService.getCurrentLocationAndAddress();
      const lat: number | null | undefined = locResult.latitude;
      const lng: number | null | undefined = locResult.longitude;

      // 2. Query backend API with real latitude & longitude
      const list = await this._catalogDataSource.getRestaurants({
        lat: lat ?? undefined,
        lng: lng ?? undefined,
        limit: 50,
      });

      // Filter list to valid restaurants
      this.state = this.state.copyWith({
        restaurants: new AsyncData(list),
        location: locResult,
      });
    } catch (e) {
      this.state = this.state.copyWith({
        restaurants: new AsyncError(e, (e as any)?.stack),
      });
    }
  }
}

export const nearYouViewModelProvider = NotifierProvider<NearYouViewModel, NearYouState>(() => new NearYouViewModel());
