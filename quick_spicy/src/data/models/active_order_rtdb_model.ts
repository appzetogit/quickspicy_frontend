import { str, tryParseDouble, tryParseInt } from './json_utils';

/** RTDB node schema for `active_orders/{orderMongoId}`. */
export class ActiveOrderRtdbModel {
  readonly lat: number | null;
  readonly lng: number | null;
  readonly heading: number;
  readonly speed: number;
  readonly accuracy: number;
  readonly restaurantLat: number | null;
  readonly restaurantLng: number | null;
  readonly customerLat: number | null;
  readonly customerLng: number | null;
  readonly polyline: string | null;
  readonly status: string | null;
  readonly lastUpdated: number | null;

  constructor(
    p: {
      lat?: number | null;
      lng?: number | null;
      heading?: number;
      speed?: number;
      accuracy?: number;
      restaurantLat?: number | null;
      restaurantLng?: number | null;
      customerLat?: number | null;
      customerLng?: number | null;
      polyline?: string | null;
      status?: string | null;
      lastUpdated?: number | null;
    } = {},
  ) {
    this.lat = p.lat ?? null;
    this.lng = p.lng ?? null;
    this.heading = p.heading ?? 0.0;
    this.speed = p.speed ?? 0.0;
    this.accuracy = p.accuracy ?? 0.0;
    this.restaurantLat = p.restaurantLat ?? null;
    this.restaurantLng = p.restaurantLng ?? null;
    this.customerLat = p.customerLat ?? null;
    this.customerLng = p.customerLng ?? null;
    this.polyline = p.polyline ?? null;
    this.status = p.status ?? null;
    this.lastUpdated = p.lastUpdated ?? null;
  }

  /** Check if location was updated within the last 60 seconds. */
  get isStale(): boolean {
    if (this.lastUpdated == null) return true;
    const diffMs = Date.now() - this.lastUpdated;
    return diffMs > 60000;
  }

  static fromMap(map: Record<string, any>): ActiveOrderRtdbModel {
    const parseNum = (val: unknown): number | null => {
      if (typeof val === 'number') return val;
      if (typeof val === 'string') return tryParseDouble(val);
      return null;
    };

    const parseEpoch = (val: unknown): number | null => {
      if (typeof val === 'number') return Math.trunc(val);
      if (typeof val === 'string') return tryParseInt(val);
      return null;
    };

    // Read both `lat`/`lng` and legacy `boy_lat`/`boy_lng`.
    const latitude = parseNum(map['lat']) ?? parseNum(map['boy_lat']);
    const longitude = parseNum(map['lng']) ?? parseNum(map['boy_lng']);

    return new ActiveOrderRtdbModel({
      lat: latitude,
      lng: longitude,
      heading: parseNum(map['heading']) ?? 0.0,
      speed: parseNum(map['speed']) ?? 0.0,
      accuracy: parseNum(map['accuracy']) ?? 0.0,
      restaurantLat: parseNum(map['restaurant_lat']),
      restaurantLng: parseNum(map['restaurant_lng']),
      customerLat: parseNum(map['customer_lat']),
      customerLng: parseNum(map['customer_lng']),
      polyline: map['polyline'] != null ? str(map['polyline']) : null,
      status: map['status'] != null ? str(map['status']) : null,
      lastUpdated: parseEpoch(map['last_updated']),
    });
  }
}
