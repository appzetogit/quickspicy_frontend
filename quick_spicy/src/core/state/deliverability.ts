/**
 * Restaurants that cannot deliver to the customer's delivery address.
 *
 * The server lists them (with `includeOutOfRange=true`) flagged
 * `isDeliverable: false` with a reason ("You're 7.2 km away; X delivers within
 * 5 km."). The catalog data source records each answer here together with the
 * point it was asked for, so the cart can refuse a dish from one of them
 * wherever Add was tapped, and the restaurant page can say why.
 *
 * An answer only counts for the point it was given for: after the customer
 * picks another address it is ignored until the server answers again. An
 * unknown restaurant is never blocked here; checkout has the final say.
 */
export interface DeliverabilityPoint {
  lat: number;
  lng: number;
}

/** About 100 m: GPS drift must not drop an answer, a new address must. */
const SAME_PLACE_DEGREES = 0.001;

const DEFAULT_REASON = 'This restaurant does not deliver to your location.';

const blocked = new Map<string, { reason: string; point: DeliverabilityPoint }>();

const samePlace = (a: DeliverabilityPoint, b: DeliverabilityPoint): boolean =>
  Math.abs(a.lat - b.lat) < SAME_PLACE_DEGREES && Math.abs(a.lng - b.lng) < SAME_PLACE_DEGREES;

export const Deliverability = {
  /** Records the server's answer for [point]. No flag (an older server) or no point changes nothing. */
  note(
    restaurantId: string,
    isDeliverable: boolean | null | undefined,
    reason: string | null | undefined,
    point: DeliverabilityPoint | null | undefined,
  ): void {
    if (!restaurantId || isDeliverable == null || point == null) return;
    if (isDeliverable) blocked.delete(restaurantId);
    else blocked.set(restaurantId, { reason: reason && reason.length > 0 ? reason : DEFAULT_REASON, point });
  },

  /** Why this restaurant cannot deliver to [point], or null when it can (or is unknown). */
  reasonFor(restaurantId: string | null | undefined, point: DeliverabilityPoint | null | undefined): string | null {
    if (!restaurantId || point == null) return null;
    const entry = blocked.get(restaurantId);
    return entry != null && samePlace(entry.point, point) ? entry.reason : null;
  },
};
