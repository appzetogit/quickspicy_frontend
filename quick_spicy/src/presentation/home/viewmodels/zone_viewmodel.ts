import { AsyncData, AsyncLoading, AsyncNotifier, AsyncNotifierProvider, Provider } from '../../../core/state/riverpod';
import { ZoneModel } from '../../../data/models/zone_model';
import { catalogRemoteDataSourceProvider } from '../../../di/catalog_providers';
import { UserLocation, deliveryPointProvider } from './user_location_provider';

/**
 * Detects the serviceable zone for the user's location.
 *
 * The zone is kept for delivery fees, COD and zone-targeted banners. It no
 * longer scopes restaurant listings or search — those go by distance range
 * from the delivery point. When location is unavailable or the point is out of
 * coverage, we fall back to unscoped (national) listings rather than showing
 * an empty app.
 */
export class ZoneViewModel extends AsyncNotifier<ZoneModel> {
  build(): Promise<ZoneModel> {
    return this._detect();
  }

  private async _detect(): Promise<ZoneModel> {
    // The delivery address decides the zone, not the phone: a customer in
    // Bhiwandi ordering to Indore is served by Indore's zone, and the zone id
    // is a strict filter on every listing.
    this.ref.watch(deliveryPointProvider);
    // A picked address is already a point; it does not wait for GPS.
    if (UserLocation.selectedAddressPoint == null) await UserLocation.current();
    const point = UserLocation.discoveryPoint;
    if (point == null) return ZoneModel.unknown;

    const repo = this.ref.read(catalogRemoteDataSourceProvider);
    try {
      return await repo.detectZone({ lat: point.lat, lng: point.lng });
    } catch {
      // Zone detection must never hard-fail the app — unscoped listings are a
      // usable fallback.
      return ZoneModel.unknown;
    }
  }

  async refresh(): Promise<void> {
    this.state = new AsyncLoading<ZoneModel>();
    this.state = new AsyncData(await this._detect());
  }
}

export const zoneViewModelProvider = AsyncNotifierProvider<ZoneViewModel, ZoneModel>(() => new ZoneViewModel());

/** The zone id to scope catalog calls with, or null when undetected. */
export const currentZoneIdProvider = Provider<string | null>((ref) => {
  return ref.watch(zoneViewModelProvider).value?.zoneId ?? null;
});
