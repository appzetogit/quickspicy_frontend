import { asList, isMap, str, tryParseDouble, type Json } from './json_utils';

/** One offer the server put on the bill. */
export interface AppliedCoupon {
  code: string;
  /** Off the food. */
  discount: number;
  /** Off the delivery fee (free delivery). */
  deliveryDiscount: number;
  /** Works only on its own. */
  exclusive: boolean;
}

/** The server's limit on offers per order. */
export const MAX_OFFERS = 2;

export interface OrderPricingParams {
  subtotal: number;
  tax: number;
  packagingFee: number;
  deliveryFee: number;
  deliveryFeeGst: number;
  platformFee: number;
  quickDeliveryFee: number;
  discount: number;
  tip?: number;
  roundOff?: number;
  total: number;
  gstRate?: number;
  deliveryFeeGstRate?: number;
  currency: string;
  deliveryMode: string;
  couponCode?: string | null;
  appliedCoupon?: Json | null;
  couponErrorCode?: string | null;
  couponErrorMessage?: string | null;
  appliedCoupons?: AppliedCoupon[];
  couponErrors?: { couponCode: string; code: string; message: string }[];
  roadDistanceKm?: number | null;
  raw?: Json;
}

/**
 * Server-computed bill from `POST /food/orders/calculate`.
 *
 * Pricing is server-owned: never compute or adjust these numbers client-side.
 * The same object is echoed straight back into `POST /food/orders`.
 */
export class OrderPricing {
  readonly subtotal: number;
  readonly tax: number;
  readonly packagingFee: number;
  readonly deliveryFee: number;
  readonly deliveryFeeGst: number;
  readonly platformFee: number;
  readonly quickDeliveryFee: number;
  readonly discount: number;
  readonly tip: number;
  /** Paise left off so the total is whole rupees; 0 when there were none. */
  readonly roundOff: number;
  readonly total: number;

  /**
   * Percentages behind [tax] and [deliveryFeeGst], for labelling bill rows.
   * 0 when the server did not send them (older backend).
   */
  readonly gstRate: number;
  readonly deliveryFeeGstRate: number;
  readonly currency: string;
  readonly deliveryMode: string;
  readonly couponCode: string | null;

  /**
   * Null when a coupon was rejected — `couponCode` is echoed back either way,
   * so this is the only reliable "did the discount land" signal.
   */
  readonly appliedCoupon: Json | null;

  /**
   * Stable machine reason a coupon was refused (`min-order`, `wrong-time`,
   * `used-up`, …). Null when none was sent or the coupon applied.
   */
  readonly couponErrorCode: string | null;

  /**
   * Customer-facing refusal text, written by the server. Shown verbatim —
   * the phone never composes its own wording for these.
   */
  readonly couponErrorMessage: string | null;

  /** Every offer on this bill, in the order they were added. */
  readonly appliedCoupons: AppliedCoupon[];
  /** Why each refused code is not on the bill. */
  readonly couponErrors: { couponCode: string; code: string; message: string }[];

  readonly roadDistanceKm: number | null;

  /** Verbatim server payload, echoed into order creation unchanged. */
  readonly raw: Json;

  constructor(p: OrderPricingParams) {
    this.subtotal = p.subtotal;
    this.tax = p.tax;
    this.packagingFee = p.packagingFee;
    this.deliveryFee = p.deliveryFee;
    this.deliveryFeeGst = p.deliveryFeeGst;
    this.platformFee = p.platformFee;
    this.quickDeliveryFee = p.quickDeliveryFee;
    this.discount = p.discount;
    this.tip = p.tip ?? 0;
    this.roundOff = p.roundOff ?? 0;
    this.total = p.total;
    this.gstRate = p.gstRate ?? 0;
    this.deliveryFeeGstRate = p.deliveryFeeGstRate ?? 0;
    this.currency = p.currency;
    this.deliveryMode = p.deliveryMode;
    this.couponCode = p.couponCode ?? null;
    this.appliedCoupon = p.appliedCoupon ?? null;
    this.couponErrorCode = p.couponErrorCode ?? null;
    this.couponErrorMessage = p.couponErrorMessage ?? null;
    this.appliedCoupons = p.appliedCoupons ?? [];
    this.couponErrors = p.couponErrors ?? [];
    this.roadDistanceKm = p.roadDistanceKm ?? null;
    this.raw = p.raw ?? {};
  }

  /**
   * How the server chose the delivery fee — `distance`,
   * `distance_over_range`, `free_delivery_threshold`, or `default*` when the
   * distance was unknown.
   */
  get deliveryFeeSource(): string {
    const b = this.raw['deliveryFeeBreakdown'];
    return str((isMap(b) ? b['source'] : null) ?? '');
  }

  /** The part of [deliveryFee] that is surge. 0 when none is running. */
  get deliverySurgeFee(): number {
    const b = this.raw['deliveryFeeBreakdown'];
    return OrderPricing._d(isMap(b) ? b['surgeFee'] : null);
  }

  /** Same for the GST rows: the rate this bill used. */
  static gstInfo(rate: number, on: string): string {
    return rate > 0
      ? `${rate.toFixed(rate % 1 === 0 ? 0 : 1)}% GST on ${on}, as per government rules.`
      : `GST on ${on}, as per government rules.`;
  }

  /**
   * True once a coupon actually landed.
   *
   * Deliberately keyed off [appliedCoupon] alone: `couponCode` is echoed back
   * for refused codes too, so reading it would call a rejected coupon applied.
   */
  get hasCouponApplied(): boolean {
    return this.appliedCoupon != null;
  }

  appliedOffer(code: string): AppliedCoupon | null {
    return this.appliedCoupons.find((c) => c.code === code) ?? null;
  }

  /** The delivery fee before free-delivery offers, so its row and theirs add up. */
  get deliveryFeeBeforeOffers(): number {
    return this.deliveryFee + this.appliedCoupons.reduce((sum, c) => sum + c.deliveryDiscount, 0);
  }

  /** The bill's offer rows: one per offer, or one plain "Discount" when the server names none. */
  get offerRows(): { label: string; amount: number }[] {
    return offerRows(this.appliedCoupons, this.discount);
  }

  /** Room for another offer beside the ones applied. */
  get canAddOffer(): boolean {
    return this.appliedCoupons.length < MAX_OFFERS && !this.appliedCoupons.some((c) => c.exclusive);
  }

  /**
   * A code is attached but the server refused it. The code stays on the order
   * so the customer can act on [couponErrorMessage] and re-qualify.
   */
  get hasCouponError(): boolean {
    return this.couponErrorMessage != null;
  }

  /**
   * The pricing object to echo into `POST /food/orders`.
   *
   * `couponCodes` already lists only the applied ones. `couponCode` is stripped unless the last preview actually applied it: the
   * server re-prices on submit, and a code it already refused would refuse the
   * whole order rather than just being ignored.
   */
  get orderPayload(): Json {
    if (this.hasCouponApplied) return this.raw;
    const copy: Json = { ...this.raw };
    delete copy['couponCode'];
    return copy;
  }

  /** @internal shared with the other classes in this file (Dart library-private). */
  static _d(v: unknown): number {
    return OrderPricing._num(v) ?? 0.0;
  }

  /**
   * Prisma serializes `Decimal` columns as strings, so `as num?` silently
   * returns null for "130" and would zero a real charge.
   */
  static _num(v: unknown): number | null {
    if (typeof v === 'number') return v;
    return tryParseDouble(v != null ? str(v) : '');
  }

  static fromApi(json: Json): OrderPricing {
    const appliedCoupon = isMap(json['appliedCoupon']) ? (json['appliedCoupon'] as Json) : null;
    const couponError = isMap(json['couponError']) ? (json['couponError'] as Json) : null;
    const couponCodeRaw = json['couponCode'] ?? appliedCoupon?.['code'];
    const km = OrderPricing._num(json['roadDistanceKm']);
    return new OrderPricing({
      subtotal: OrderPricing._d(json['subtotal']),
      tax: OrderPricing._d(json['tax']),
      packagingFee: OrderPricing._d(json['packagingFee']),
      deliveryFee: OrderPricing._d(json['deliveryFee']),
      deliveryFeeGst: OrderPricing._d(json['deliveryFeeGst']),
      platformFee: OrderPricing._d(json['platformFee']),
      quickDeliveryFee: OrderPricing._d(json['quickDeliveryFee']),
      // Same discount, different key across backend responses — mirrors the
      // fallback chain OrderModel already uses for a placed order's pricing.
      discount: OrderPricing._d(json['discount'] ?? json['discountAmount'] ?? json['couponDiscount']),
      tip: OrderPricing._d(json['tipAmount'] ?? json['tip']),
      roundOff: OrderPricing._d(json['roundOff']),
      total: OrderPricing._d(json['total'] ?? json['finalAmount'] ?? json['totalPayable']),
      gstRate: OrderPricing._d(json['gstRate']),
      deliveryFeeGstRate: OrderPricing._d(json['deliveryFeeGstRate']),
      currency: str(json['currency'] ?? 'INR'),
      deliveryMode: str(json['deliveryMode'] ?? 'basic'),
      couponCode: couponCodeRaw != null ? str(couponCodeRaw) : null,
      appliedCoupon: appliedCoupon,
      couponErrorCode: couponError?.['code'] != null ? str(couponError['code']) : null,
      couponErrorMessage: couponError?.['message'] != null ? str(couponError['message']) : null,
      appliedCoupons: parseAppliedCoupons(
        Array.isArray(json['appliedCoupons']) ? json['appliedCoupons'] : appliedCoupon != null ? [appliedCoupon] : [],
      ),
      couponErrors: (asList(json['couponErrors']) ?? [])
        .filter(isMap)
        .map((e) => ({ couponCode: str(e['couponCode'] ?? ''), code: str(e['code'] ?? ''), message: str(e['message'] ?? '') })),
      // 0 means the server could not route it, not that the restaurant is
      // next door — treat it as unknown rather than print "0.0 km".
      roadDistanceKm: km != null && km > 0 ? km : null,
      raw: json,
    });
  }
}

/** `appliedCoupons` of a bill, or `appliedOffers` of a placed order. */
export function parseAppliedCoupons(raw: unknown): AppliedCoupon[] {
  return (asList(raw) ?? [])
    .filter(isMap)
    .map((c) => ({
      code: str(c['code'] ?? ''),
      discount: OrderPricing._d(c['discount']),
      deliveryDiscount: OrderPricing._d(c['deliveryDiscount']),
      exclusive: c['exclusive'] === true,
    }))
    .filter((c) => c.code.length > 0);
}

/**
 * One row per offer. Anything in [discount] the offers do not account for
 * still gets a row, so the bill always adds up.
 */
export function offerRows(offers: AppliedCoupon[], discount: number): { label: string; amount: number }[] {
  const rows = offers.flatMap((c) => [
    ...(c.discount > 0 ? [{ label: `Discount (${c.code})`, amount: c.discount }] : []),
    ...(c.deliveryDiscount > 0 ? [{ label: `Free Delivery (${c.code})`, amount: c.deliveryDiscount }] : []),
  ]);
  const rest = Math.round((discount - offers.reduce((sum, c) => sum + c.discount, 0)) * 100) / 100;
  if (rest > 0) rows.push({ label: 'Discount', amount: rest });
  return rows;
}

/**
 * A menu price that moved between adding to cart and checking out.
 *
 * Non-empty `priceChanges` must be confirmed by the user before the order is
 * submitted — that is the entire reason the backend returns it.
 */
export class PriceChange {
  readonly itemId: string;
  readonly name: string;
  readonly previousPrice: number;
  readonly price: number;

  constructor(p: { itemId: string; name: string; previousPrice: number; price: number }) {
    this.itemId = p.itemId;
    this.name = p.name;
    this.previousPrice = p.previousPrice;
    this.price = p.price;
  }

  static fromApi(json: Json): PriceChange {
    return new PriceChange({
      itemId: str(json['itemId'] ?? ''),
      name: str(json['name'] ?? ''),
      previousPrice: OrderPricing._d(json['previousPrice']),
      price: OrderPricing._d(json['price']),
    });
  }
}

/** Full `/calculate` result: authoritative items, price drift, and the bill. */
/**
 * Which ways to pay the server accepts for this cart (`paymentAvailability` on
 * POST /food/orders/calculate): zone/platform switches, COD eligibility. A
 * missing object (older server) means everything is available.
 */
export interface PaymentAvailability {
  codAvailable: boolean;
  codMessage: string;
  onlineAvailable: boolean;
  onlineMessage: string;
  walletAvailable: boolean;
  walletMessage: string;
  noneAvailable: boolean;
  noneMessage: string;
}

export class OrderCalculation {
  readonly items: Json[];
  readonly priceChanges: PriceChange[];
  readonly pricing: OrderPricing;
  readonly paymentAvailability: PaymentAvailability;
  /** The customer's wallet balance; null when the server did not send it. */
  readonly walletBalance: number | null;

  constructor(p: {
    items: Json[];
    priceChanges: PriceChange[];
    pricing: OrderPricing;
    paymentAvailability?: PaymentAvailability;
    walletBalance?: number | null;
  }) {
    this.items = p.items;
    this.priceChanges = p.priceChanges;
    this.pricing = p.pricing;
    this.walletBalance = p.walletBalance ?? null;
    this.paymentAvailability = p.paymentAvailability ?? {
      codAvailable: true,
      codMessage: '',
      onlineAvailable: true,
      onlineMessage: '',
      walletAvailable: true,
      walletMessage: '',
      noneAvailable: false,
      noneMessage: '',
    };
  }

  get hasPriceChanges(): boolean {
    return this.priceChanges.length > 0;
  }

  static fromApi(json: Json): OrderCalculation {
    return new OrderCalculation({
      items: (asList(json['items']) ?? []).filter(isMap),
      priceChanges: (asList(json['priceChanges']) ?? []).filter(isMap).map((e) => PriceChange.fromApi(e)),
      pricing: OrderPricing.fromApi(isMap(json['pricing']) ? json['pricing'] : {}),
      walletBalance: isMap(json['wallet']) && typeof json['wallet']['balance'] === 'number' ? json['wallet']['balance'] : null,
      paymentAvailability: (() => {
        const a = json['paymentAvailability'];
        if (!isMap(a)) return undefined;
        const s = (v: unknown) => (typeof v === 'string' ? v : '');
        return {
          codAvailable: a['codAvailable'] !== false,
          codMessage: s(a['codMessage']),
          onlineAvailable: a['onlinePaymentAvailable'] !== false,
          onlineMessage: s(a['onlinePaymentMessage']),
          walletAvailable: a['walletPaymentAvailable'] !== false,
          walletMessage: s(a['walletPaymentMessage']),
          noneAvailable: a['noPaymentMethodAvailable'] === true,
          noneMessage: s(a['noPaymentMethodMessage']),
        };
      })(),
    });
  }
}

/**
 * One admin-configured delivery distance band, from
 * `GET /food/admin/fee-settings/public` → `feeSettings.deliveryFeeRanges`.
 */
export class DeliveryFeeBand {
  readonly minKm: number;
  readonly maxKm: number;
  readonly fee: number;

  /** Added per km on top of [fee]; 0 when the band is a flat price. */
  readonly feePerKm: number;

  constructor(p: { minKm: number; maxKm: number; fee: number; feePerKm?: number }) {
    this.minKm = p.minKm;
    this.maxKm = p.maxKm;
    this.fee = p.fee;
    this.feePerKm = p.feePerKm ?? 0;
  }

  static fromApi(json: Json): DeliveryFeeBand {
    return new DeliveryFeeBand({
      minKm: OrderPricing._d(json['min']),
      maxKm: OrderPricing._d(json['max']),
      fee: OrderPricing._d(json['fee']),
      feePerKm: OrderPricing._d(json['feePerKm']),
    });
  }

  contains(km: number): boolean {
    return km >= this.minKm && km <= this.maxKm;
  }
}
