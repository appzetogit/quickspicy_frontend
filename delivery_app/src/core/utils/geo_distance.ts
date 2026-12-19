/** Distances between map points, and the rider's live distance to a stop. */

export interface LatLngPoint {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_KM = 6378.137;
const toRad = (d: number) => (d * Math.PI) / 180;

/** Straight-line (haversine) km. */
export function straightLineKm(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * How much longer the road is than the straight line, from one routed answer.
 * Multiplying the live straight line by it gives a road distance that moves
 * with every GPS fix, without a route call per fix. 1 when the route is
 * missing or the points are too close for the ratio to mean anything.
 */
export function roadFactor(roadKm: unknown, straightKm: number): number {
  if (typeof roadKm !== 'number' || !(roadKm > 0) || straightKm < 0.1) return 1;
  return Math.min(4, Math.max(1, roadKm / straightKm));
}
