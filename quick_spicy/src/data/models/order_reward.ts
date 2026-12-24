/** A coupon unlocked by the customer's earlier orders. */
export interface OrderReward {
  id: string;
  state: 'available' | 'redeemed' | 'expired' | 'unavailable';
  /** Why it is unavailable, in the server's words. */
  reason: string;
  title: string;
  message: string;
  couponCode: string;
  /** "30% OFF up to ₹60", as the server writes it. */
  headline: string;
  conditions: string[];
  image: string;
  expiresAt: Date | null;
}

export function orderRewardFromApi(json: Record<string, any>): OrderReward {
  const s = (key: string) => (json[key] == null ? '' : String(json[key]));
  const expires = s('expiresAt').length > 0 ? new Date(s('expiresAt')) : null;
  const state = s('state');
  return {
    id: s('id'),
    state: state === 'available' || state === 'redeemed' || state === 'expired' ? state : 'unavailable',
    reason: s('reason'),
    title: s('title'),
    message: s('message'),
    couponCode: s('couponCode'),
    headline: s('headline'),
    conditions: (Array.isArray(json['conditions']) ? json['conditions'] : [json['conditions']])
      .map((c) => String(c ?? '').trim())
      .filter((c) => c.length > 0),
    image: s('image'),
    expiresAt: expires != null && !Number.isNaN(expires.getTime()) ? expires : null,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "31 Dec 2026". */
export function rewardDate(d: Date): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
