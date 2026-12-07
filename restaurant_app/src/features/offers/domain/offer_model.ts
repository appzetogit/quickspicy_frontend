/** Dart `num.tryParse` semantics: a number, or a numeric string, else null. */
function asNum(v: any): number | null {
  if (typeof v === 'number') return v;
  const s = (v ?? '').toString().trim();
  if (s.length === 0) return null;
  const n = Number(s);
  return Number.isNaN(n) ? null : n;
}

/** Dart `num.toInt()` truncates toward zero. */
function toInt(n: number | null): number | null {
  return n == null ? null : Math.trunc(n);
}

/** Dart `num.toStringAsFixed(0)` rounds half away from zero. */
function fixed0(n: number): string {
  return (Math.sign(n) * Math.round(Math.abs(n))).toFixed(0);
}

/**
 * A restaurant's coupon, as `GET /food/restaurant/my-offers` returns it.
 *
 * The server words and classifies each offer -- [headline], [conditions],
 * [state] -- so this screen says exactly what customers see and never works
 * out an offer's status from dates on the phone.
 */
export class OfferModel {
  readonly id: string;
  readonly couponCode: string;

  /** `percentage` or `flat_price` (older data may say `flat-price`). */
  readonly discountType: string;
  readonly discountValue: number;
  readonly minOrderValue: number;
  readonly maxDiscount: number | null;
  readonly usageLimit: number | null;
  readonly perUserLimit: number | null;
  readonly usedCount: number;
  readonly isFirstOrderOnly: boolean;
  readonly customerScope: string;
  readonly newToRestaurantOnly: boolean;

  /** 0 = Sunday .. 6 = Saturday, India time. Empty means every day. */
  readonly activeDays: number[];

  /** "HH:mm", India time; both null means all day. */
  readonly activeFromTime: string | null;
  readonly activeToTime: string | null;
  readonly startDate: Date | null;
  readonly endDate: Date | null;
  readonly status: string;

  /** live | scheduled | paused | exhausted | expired | ended -- from the server. */
  readonly state: string;

  /** "50% OFF up to ₹100", worded by the server exactly as customers see it. */
  readonly headline: string;
  readonly conditions: string[];
  readonly results: OfferResults;

  /**
   * A used coupon cannot be deleted (it is ended instead, keeping its results)
   * and its code cannot change.
   */
  readonly canDelete: boolean;
  readonly canChangeCode: boolean;

  constructor(p: {
    id: string;
    couponCode: string;
    discountType: string;
    discountValue: number;
    minOrderValue: number;
    maxDiscount: number | null;
    usageLimit: number | null;
    perUserLimit: number | null;
    usedCount: number;
    isFirstOrderOnly: boolean;
    customerScope: string;
    newToRestaurantOnly: boolean;
    activeDays: number[];
    activeFromTime: string | null;
    activeToTime: string | null;
    startDate: Date | null;
    endDate: Date | null;
    status: string;
    state: string;
    headline: string;
    conditions: string[];
    results: OfferResults;
    canDelete: boolean;
    canChangeCode: boolean;
  }) {
    this.id = p.id;
    this.couponCode = p.couponCode;
    this.discountType = p.discountType;
    this.discountValue = p.discountValue;
    this.minOrderValue = p.minOrderValue;
    this.maxDiscount = p.maxDiscount;
    this.usageLimit = p.usageLimit;
    this.perUserLimit = p.perUserLimit;
    this.usedCount = p.usedCount;
    this.isFirstOrderOnly = p.isFirstOrderOnly;
    this.customerScope = p.customerScope;
    this.newToRestaurantOnly = p.newToRestaurantOnly;
    this.activeDays = p.activeDays;
    this.activeFromTime = p.activeFromTime;
    this.activeToTime = p.activeToTime;
    this.startDate = p.startDate;
    this.endDate = p.endDate;
    this.status = p.status;
    this.state = p.state;
    this.headline = p.headline;
    this.conditions = p.conditions;
    this.results = p.results;
    this.canDelete = p.canDelete;
    this.canChangeCode = p.canChangeCode;
  }

  static fromJson(json: Record<string, any>): OfferModel {
    // Stored in UTC; shown and edited as the restaurant's local calendar day.
    // (JS Dates are instants; local getters give the local day.)
    const parseDate = (v: any): Date | null => {
      if (v == null) return null;
      const d = new Date(v.toString());
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const asText = (v: any): string | null => {
      const s = v?.toString().trim();
      return s == null || s.length === 0 ? null : s;
    };

    const discountType = (json['discountType'] ?? 'percentage').toString();
    const usedCount = toInt(asNum(json['usedCount'])) ?? 0;
    const status = (json['status'] ?? 'active').toString();
    const results = json['results'];

    return new OfferModel({
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      couponCode: (json['couponCode'] ?? '').toString(),
      discountType,
      discountValue: asNum(json['discountValue']) ?? 0,
      minOrderValue: asNum(json['minOrderValue']) ?? 0,
      maxDiscount: asNum(json['maxDiscount']),
      usageLimit: toInt(asNum(json['usageLimit'])),
      perUserLimit: toInt(asNum(json['perUserLimit'])),
      usedCount,
      isFirstOrderOnly: json['isFirstOrderOnly'] === true,
      customerScope: (json['customerScope'] ?? 'all').toString(),
      newToRestaurantOnly: json['newToRestaurantOnly'] === true,
      activeDays: (Array.isArray(json['activeDays']) ? (json['activeDays'] as any[]) : [])
        .map((d) => toInt(asNum(d)))
        .filter((d): d is number => d != null),
      activeFromTime: asText(json['activeFromTime']),
      activeToTime: asText(json['activeToTime']),
      startDate: parseDate(json['startDate']),
      endDate: parseDate(json['endDate']),
      status,
      // Older servers send no state; fall back to the stored status.
      state: asText(json['state']) ?? (status === 'active' ? 'live' : 'ended'),
      headline: asText(json['headline']) ?? '',
      conditions: (Array.isArray(json['conditions']) ? (json['conditions'] as any[]) : [])
        .map((c) => String(c))
        .filter((c) => c.length > 0),
      results: OfferResults.fromJson(
        results != null && typeof results === 'object' ? (results as Record<string, any>) : {},
      ),
      canDelete: typeof json['canDelete'] === 'boolean' ? (json['canDelete'] as boolean) : usedCount === 0,
      canChangeCode:
        typeof json['canChangeCode'] === 'boolean' ? (json['canChangeCode'] as boolean) : usedCount === 0,
    });
  }

  get isPercentage(): boolean {
    return this.discountType === 'percentage';
  }

  /** Still running, as opposed to finished for good. */
  get isRunning(): boolean {
    return this.state === 'live' || this.state === 'scheduled' || this.state === 'paused';
  }

  get canPause(): boolean {
    return this.state === 'live' || this.state === 'scheduled';
  }

  get canResume(): boolean {
    return this.state === 'paused';
  }

  /** Who the coupon is for, as the form's single choice. */
  get audience(): CouponAudience {
    return this.newToRestaurantOnly
      ? CouponAudience.newToRestaurant
      : this.customerScope === 'first_time' || this.customerScope === 'first-time' || this.isFirstOrderOnly
        ? CouponAudience.firstOrder
        : CouponAudience.everyone;
  }

  /** The headline, or a plain fallback from an older server. */
  get displayHeadline(): string {
    return this.headline.length > 0
      ? this.headline
      : this.isPercentage
        ? `${fixed0(this.discountValue)}% OFF`
        : `₹${fixed0(this.discountValue)} OFF`;
  }
}

/** How an offer has done, from the server. Never computed on the phone. */
export class OfferResults {
  readonly orders: number;
  readonly customers: number;
  readonly discountGiven: number;
  readonly sales: number;

  constructor(p: { orders?: number; customers?: number; discountGiven?: number; sales?: number } = {}) {
    this.orders = p.orders ?? 0;
    this.customers = p.customers ?? 0;
    this.discountGiven = p.discountGiven ?? 0;
    this.sales = p.sales ?? 0;
  }

  static fromJson(json: Record<string, any>): OfferResults {
    return new OfferResults({
      orders: toInt(asNum(json['orders'])) ?? 0,
      customers: toInt(asNum(json['customers'])) ?? 0,
      discountGiven: asNum(json['discountGiven']) ?? 0,
      sales: asNum(json['sales']) ?? 0,
    });
  }
}

export enum CouponAudience {
  everyone = 'everyone',
  newToRestaurant = 'newToRestaurant',
  firstOrder = 'firstOrder',
}

/**
 * What the create and edit form sends. One shape for both, so an edit can
 * never quietly send less than creating would.
 */
export class OfferDraft {
  readonly couponCode: string;
  readonly isPercentage: boolean;
  readonly discountValue: number;
  readonly maxDiscount: number | null;
  readonly minOrderValue: number;
  readonly usageLimit: number | null;
  readonly perUserLimit: number | null;
  readonly startDate: Date | null;
  readonly endDate: Date;
  readonly audience: CouponAudience;
  readonly activeDays: number[];
  readonly activeFromTime: string | null;
  readonly activeToTime: string | null;

  constructor(p: {
    couponCode: string;
    isPercentage: boolean;
    discountValue: number;
    maxDiscount: number | null;
    minOrderValue: number;
    usageLimit: number | null;
    perUserLimit: number | null;
    startDate: Date | null;
    endDate: Date;
    audience: CouponAudience;
    activeDays: number[];
    activeFromTime: string | null;
    activeToTime: string | null;
  }) {
    this.couponCode = p.couponCode;
    this.isPercentage = p.isPercentage;
    this.discountValue = p.discountValue;
    this.maxDiscount = p.maxDiscount;
    this.minOrderValue = p.minOrderValue;
    this.usageLimit = p.usageLimit;
    this.perUserLimit = p.perUserLimit;
    this.startDate = p.startDate;
    this.endDate = p.endDate;
    this.audience = p.audience;
    this.activeDays = p.activeDays;
    this.activeFromTime = p.activeFromTime;
    this.activeToTime = p.activeToTime;
  }

  private static _day(d: Date): string {
    return `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`;
  }

  toJson(): Record<string, any> {
    return {
      couponCode: this.couponCode,
      discountType: this.isPercentage ? 'percentage' : 'flat_price',
      discountValue: this.discountValue,
      ...(this.isPercentage ? { maxDiscount: this.maxDiscount } : {}),
      minOrderValue: this.minOrderValue,
      // 0 clears a limit: the server stores it as "unlimited".
      usageLimit: this.usageLimit ?? 0,
      perUserLimit: this.perUserLimit ?? 0,
      // Calendar days, which the server reads as whole days in India.
      ...(this.startDate != null ? { startDate: OfferDraft._day(this.startDate) } : {}),
      endDate: OfferDraft._day(this.endDate),
      customerScope: this.audience === CouponAudience.firstOrder ? 'first_time' : 'all',
      newToRestaurantOnly: this.audience === CouponAudience.newToRestaurant,
      activeDays: this.activeDays,
      // Empty strings clear a window on edit.
      activeFromTime: this.activeFromTime ?? '',
      activeToTime: this.activeToTime ?? '',
    };
  }
}
