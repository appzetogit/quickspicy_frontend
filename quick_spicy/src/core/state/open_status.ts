/**
 * Restaurants the server said are not taking orders now: switched off, or
 * outside their hours. Checkout refuses such an order, so the cart refuses the
 * dish wherever Add is tapped, and the restaurant page says why.
 *
 * An answer counts for a few minutes only, so one that has reopened is never
 * kept shut by old news. An unknown restaurant is never blocked here; checkout
 * has the final say.
 */
const COUNTS_FOR_MS = 5 * 60 * 1000;

const closed = new Map<string, { reason: string; at: number }>();

export const OpenStatus = {
  /** Records the server's answer. No flag (an older server) changes nothing. */
  note(
    restaurantId: string,
    isOpen: boolean | null | undefined,
    { name = '', opensLabel = '' }: { name?: string; opensLabel?: string } = {},
  ): void {
    if (!restaurantId || isOpen == null) return;
    if (isOpen) {
      closed.delete(restaurantId);
      return;
    }
    const who = name.trim().length > 0 ? name.trim() : 'This restaurant';
    // Only an opening time is worth adding: "Temporarily closed" repeats the message.
    const next = opensLabel.startsWith('Opening ') ? ` ${opensLabel}.` : '';
    closed.set(restaurantId, { reason: `${who} is not taking orders right now.${next}`, at: Date.now() });
  },

  /** Why this restaurant cannot take an order now, or null when it can (or is unknown). */
  closedReason(restaurantId: string | null | undefined): string | null {
    const entry = restaurantId ? closed.get(restaurantId) : undefined;
    return entry != null && Date.now() - entry.at < COUNTS_FOR_MS ? entry.reason : null;
  },
};
