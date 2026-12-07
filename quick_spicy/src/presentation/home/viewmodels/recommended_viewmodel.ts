import { ApiPaths } from '../../../core/config/api_config';
import { FutureProvider } from '../../../core/state/riverpod';
import { apiClientProvider } from '../../../di/network_providers';
import { UserLocation } from './user_location_provider';
import { currentZoneIdProvider } from './zone_viewmodel';

/**
 * Restaurant ids the admin picked for "Recommended For You" (Landing settings
 * → Recommended), in the order the server gives them — the admin's order, or
 * nearest first when the zone is set to that.
 *
 * Only ids: the home screen matches them against its own restaurant feed,
 * which carries open status, offers, rating and delivery time for this
 * customer's location. Empty on failure, so the section falls back to the feed.
 */
export const recommendedRestaurantIdsProvider = FutureProvider<string[]>(async (ref) => {
  const zoneId = ref.watch(currentZoneIdProvider);
  const point = UserLocation.discoveryPoint;
  try {
    const data = await ref.watch(apiClientProvider).get<Record<string, any>>(ApiPaths.landingSettings, {
      query: { zoneId, lat: point?.lat, lng: point?.lng },
      auth: false,
    });
    const list = Array.isArray(data?.['recommendedRestaurants']) ? (data['recommendedRestaurants'] as any[]) : [];
    return list
      .map((r) => String(r?.['_id'] ?? r?.['id'] ?? ''))
      .filter((id) => id.length > 0);
  } catch {
    return [];
  }
});
