import { Provider } from '../core/state/riverpod';
import { LocationService } from '../platform/location/location_service';

export const locationServiceProvider = Provider<LocationService>((ref) => {
  return new LocationService();
});
