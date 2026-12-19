import { useEffect, useState } from 'react';

import { useProviderRef } from '../../../core/state/riverpod';
import { locationServiceProvider } from '../../../core/services/location_service';
import { straightLineKm } from '../../../core/utils/geo_distance';
import type { GeoPoint } from '../data/models/delivery_order';

/**
 * Km from the rider's current position to [destination], updated on every GPS
 * fix. Null until there is both a fix and a destination.
 */
export function useLiveDistanceKm(destination: GeoPoint | null | undefined, factor = 1): number | null {
  const ref = useProviderRef();
  const locationService = ref.read(locationServiceProvider);
  const [position, setPosition] = useState(locationService.lastPosition);

  useEffect(() => {
    const sub = locationService.positionStream.listen((p) => setPosition(p));
    return () => {
      sub.cancel();
    };
  }, [locationService]);

  if (position == null || destination == null) return null;
  return straightLineKm(position, { latitude: destination.lat, longitude: destination.lng }) * factor;
}
