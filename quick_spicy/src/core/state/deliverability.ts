/**
 * Restaurants that cannot deliver to the customer's current address.
 *
 * The server lists them (with `includeOutOfRange=true`) flagged
 * `isDeliverable: false` and a reason ("You're 7.2 km away; X delivers within
 * 5 km."). Every restaurant parsed from the API reports here, so the cart can
 * refuse a dish from one of them wherever the Add button was tapped, and the
 * restaurant page can say why. A later answer for the same restaurant (a new
 * address, a fresh list) replaces the earlier one.
 */
const blocked = new Map<string, string>();

const DEFAULT_REASON = 'This restaurant does not deliver to your location.';

export const Deliverability = {
  /** Records the server's verdict. `undefined` (an older server) changes nothing. */
  note(restaurantId: string, isDeliverable: boolean | undefined | null, reason?: string | null): void {
    if (!restaurantId || isDeliverable == null) return;
    if (isDeliverable) blocked.delete(restaurantId);
    else blocked.set(restaurantId, reason && reason.length > 0 ? reason : DEFAULT_REASON);
  },

  /** Why this restaurant cannot deliver here, or null when it can (or is unknown). */
  reasonFor(restaurantId: string | null | undefined): string | null {
    if (!restaurantId) return null;
    return blocked.get(restaurantId) ?? null;
  },

  /** Forget every verdict, e.g. when the delivery address changes. */
  clear(): void {
    blocked.clear();
  },
};
