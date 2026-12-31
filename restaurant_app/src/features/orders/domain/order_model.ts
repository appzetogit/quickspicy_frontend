function asNum(v: any): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = (v ?? '').toString().trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Dart `DateTime.tryParse`: null for empty / unparseable input. */
function tryParseDate(v: any): Date | null {
  const raw = v == null ? '' : v.toString();
  if (raw === '') return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

const str = (v: any): string => (v ?? '').toString();
const asMap = (v: any): Record<string, any> => (v != null && typeof v === 'object' && !Array.isArray(v) ? v : {});
const isMap = (v: any): v is Record<string, any> => v != null && typeof v === 'object' && !Array.isArray(v);

export class OrderItemModel {
  readonly name: string;
  readonly variantName: string;
  readonly quantity: number;
  readonly price: number;
  readonly isVeg: boolean;
  readonly notes: string;
  /** Add-ons chosen on this line: [{ addonId, name, price, quantity? }] on the order item. */
  readonly addons: ReadonlyArray<{ name: string; quantity: number }>;

  constructor(p: {
    name: string;
    variantName: string;
    quantity: number;
    price: number;
    isVeg: boolean;
    notes: string;
    addons?: ReadonlyArray<{ name: string; quantity: number }>;
  }) {
    this.name = p.name;
    this.variantName = p.variantName;
    this.quantity = p.quantity;
    this.price = p.price;
    this.isVeg = p.isVeg;
    this.notes = p.notes;
    this.addons = p.addons ?? [];
  }

  /** "Extra cheese × 1, Mayo × 2", or '' when the line has none. */
  get addonsLabel(): string {
    return this.addons.map((a) => `${a.name} × ${a.quantity}`).join(', ');
  }

  static fromJson(json: Record<string, any>): OrderItemModel {
    const rawAddons = json['addons'] ?? json['addOns'];
    return new OrderItemModel({
      name: str(json['name']),
      variantName: str(json['variantName']),
      quantity: Math.trunc(asNum(json['quantity']) ?? 1),
      price: asNum(json['price']) ?? 0,
      isVeg: json['isVeg'] === true,
      notes: str(json['notes']),
      addons: (Array.isArray(rawAddons) ? rawAddons : [])
        .map((a: any) => ({
          name: str(typeof a === 'string' ? a : a?.name).trim(),
          quantity: Math.max(1, Math.trunc(asNum(a?.quantity ?? a?.qty) ?? 1)),
        }))
        .filter((a) => a.name !== ''),
    });
  }
}

/// Drop-off address snapshot — captured on the order at checkout time, so it
/// stays correct even if the customer later edits/deletes the saved address.
export class DeliveryAddressModel {
  readonly label: string;
  readonly recipientName: string;
  readonly street: string;
  readonly additionalDetails: string;
  readonly city: string;
  readonly state: string;
  readonly zipCode: string;

  constructor(p: {
    label: string;
    recipientName: string;
    street: string;
    additionalDetails: string;
    city: string;
    state: string;
    zipCode: string;
  }) {
    this.label = p.label;
    this.recipientName = p.recipientName;
    this.street = p.street;
    this.additionalDetails = p.additionalDetails;
    this.city = p.city;
    this.state = p.state;
    this.zipCode = p.zipCode;
  }

  static fromJson(json: Record<string, any>): DeliveryAddressModel {
    return new DeliveryAddressModel({
      label: str(json['label']),
      recipientName: str(json['fullName'] ?? json['name']),
      street: str(json['street']),
      additionalDetails: str(json['additionalDetails']),
      city: str(json['city']),
      state: str(json['state']),
      zipCode: str(json['zipCode']),
    });
  }

  get isEmpty(): boolean {
    return this.street === '' && this.city === '';
  }

  get fullAddress(): string {
    return [this.street, this.additionalDetails, this.city, this.state, this.zipCode].filter((s) => s !== '').join(', ');
  }
}

/// Full fare breakdown — mirrors `pricingSchema` on the backend order model.
export class OrderPricingModel {
  readonly subtotal: number;
  readonly tax: number;
  readonly packagingFee: number;
  readonly deliveryFee: number;
  readonly platformFee: number;
  readonly discount: number;
  readonly couponCode: string;
  readonly total: number;
  readonly deliveryFeeGst: number;
  readonly deliveryTip: number;

  /// Paise left off so the customer's total is whole rupees.
  readonly roundOff: number;

  /// The customer paid extra for quick delivery: prepare this one first.
  readonly isQuickDelivery: boolean;

  /// Prep time the restaurant quoted when accepting, if the server keeps one.
  /// Seeds the dialog's prep-time stepper.
  readonly packingMinutes: number | null;

  constructor(p: {
    subtotal: number;
    tax: number;
    packagingFee: number;
    deliveryFee: number;
    platformFee: number;
    discount: number;
    couponCode: string;
    total: number;
    deliveryFeeGst?: number;
    deliveryTip?: number;
    roundOff?: number;
    packingMinutes?: number | null;
    isQuickDelivery?: boolean;
  }) {
    this.subtotal = p.subtotal;
    this.tax = p.tax;
    this.packagingFee = p.packagingFee;
    this.deliveryFee = p.deliveryFee;
    this.platformFee = p.platformFee;
    this.discount = p.discount;
    this.couponCode = p.couponCode;
    this.total = p.total;
    this.deliveryFeeGst = p.deliveryFeeGst ?? 0;
    this.deliveryTip = p.deliveryTip ?? 0;
    this.roundOff = p.roundOff ?? 0;
    this.packingMinutes = p.packingMinutes ?? null;
    this.isQuickDelivery = p.isQuickDelivery ?? false;
  }

  static fromJson(json: Record<string, any>): OrderPricingModel {
    const packing = asNum(json['packingMinutes']);
    return new OrderPricingModel({
      subtotal: asNum(json['subtotal']) ?? 0,
      tax: asNum(json['tax']) ?? 0,
      packagingFee: asNum(json['packagingFee']) ?? 0,
      deliveryFee: asNum(json['deliveryFee']) ?? 0,
      platformFee: asNum(json['platformFee']) ?? 0,
      discount: asNum(json['discount']) ?? 0,
      couponCode: str(json['couponCode']),
      total: asNum(json['total']) ?? 0,
      deliveryFeeGst: asNum(json['deliveryFeeGst']) ?? 0,
      deliveryTip: asNum(json['deliveryTip'] ?? json['tip']) ?? 0,
      roundOff: asNum(json['roundOff']) ?? 0,
      packingMinutes: packing == null ? null : Math.trunc(packing),
      isQuickDelivery: json['deliveryMode'] === 'quick',
    });
  }

  /// What the restaurant bills: its food (at its own prices) + packaging +
  /// food GST. [total] is the customer's, and also carries the delivery fee,
  /// the tip and the platform fee, none of which is the restaurant's.
  get restaurantBill(): number {
    return Math.round((this.subtotal + this.packagingFee + this.tax) * 100) / 100;
  }
}

/// What the restaurant earns on an order — the server's `finance` block.
/// Item total (+ packaging) minus QuickSpicy's commission (and any coupon share the
/// restaurant funds) is the payout. The customer's delivery fee, tax and tip
/// are not the restaurant's money and are not part of this.
export class RestaurantFinanceModel {
  readonly itemTotal: number;
  readonly packagingFee: number;
  readonly commission: number;
  readonly discountShare: number;
  readonly netPayout: number;
  readonly isSettled: boolean;

  constructor(p: {
    itemTotal: number;
    packagingFee: number;
    commission: number;
    discountShare: number;
    netPayout: number;
    isSettled: boolean;
  }) {
    this.itemTotal = p.itemTotal;
    this.packagingFee = p.packagingFee;
    this.commission = p.commission;
    this.discountShare = p.discountShare;
    this.netPayout = p.netPayout;
    this.isSettled = p.isSettled;
  }

  static fromJson(json: Record<string, any> | null, pricing: Record<string, any>): RestaurantFinanceModel {
    const subtotal = asNum(pricing['subtotal']) ?? 0;
    const packaging = asNum(pricing['packagingFee']) ?? 0;
    if (json == null) {
      // Pushes and sockets can carry an order without `finance`; the
      // commission is already on the order's pricing from checkout.
      const commission = asNum(pricing['restaurantCommission']) ?? 0;
      return new RestaurantFinanceModel({
        itemTotal: subtotal,
        packagingFee: packaging,
        commission,
        discountShare: 0,
        netPayout: Math.max(0, subtotal + packaging - commission),
        isSettled: false,
      });
    }
    return new RestaurantFinanceModel({
      itemTotal: asNum(json['itemTotal']) ?? subtotal,
      packagingFee: asNum(json['packagingFee']) ?? packaging,
      commission: asNum(json['commission']) ?? 0,
      discountShare: asNum(json['restaurantDiscountShare']) ?? 0,
      netPayout: asNum(json['netPayout']) ?? 0,
      isSettled: json['isSettled'] === true,
    });
  }

  /// Commission as a % of the item value, for the "Commission (15%)" label.
  /// Null when there is nothing to divide by.
  get commissionPercent(): number | null {
    const base = this.itemTotal + this.packagingFee;
    if (base <= 0 || this.commission <= 0) return null;
    return (this.commission / base) * 100;
  }
}

export class OrderModel {
  readonly id: string;
  readonly displayId: string;
  readonly customerName: string;
  readonly items: OrderItemModel[];
  readonly deliveryAddress: DeliveryAddressModel;
  readonly pricing: OrderPricingModel;

  /// The restaurant's own earning on this order. Show this, not [total]:
  /// [total] is what the customer paid, delivery fee and tax included.
  readonly finance: RestaurantFinanceModel;
  readonly total: number;
  readonly paymentMethod: string;
  readonly paymentStatus: string;
  readonly orderStatus: string;
  readonly dispatchStatus: string;
  /// A rider has accepted the trip. Rider name/phone are blank until then.
  readonly riderAccepted: boolean;
  readonly riderName: string;
  readonly riderPhone: string;
  readonly riderRating: number | null;
  /// The accepted rider's id, for chatting with them; '' until accepted.
  readonly riderId: string;

  /// The customer's rating of this order, once they have left one.
  readonly customerRating: number | null;
  readonly customerRatingComment: string;

  readonly cancelledBy: string;
  readonly cancellationReason: string;
  readonly sendCutlery: boolean;
  readonly note: string;
  readonly deliveryInstructions: string;
  readonly acceptanceDeadlineAt: Date | null;
  readonly createdAt: Date;

  /// Real per-status timestamps from the order's `statusHistory`, keyed by the
  /// status moved *to*. The timeline used to print `createdAt` against every
  /// step, so a 40-minute-old order looked like it was picked up instantly.
  readonly statusTimes: Record<string, Date>;

  /// Trip distance/duration from `pricing`. Null when the backend hasn't
  /// computed them yet — the UI shows nothing rather than a made-up figure.
  readonly distanceKm: number | null;
  readonly durationMins: number | null;

  /// Server ETA (`eta` from buildLiveEta): minutes until the rider reaches
  /// [etaTarget] ('restaurant' before pickup, 'customer' after). Null = unknown.
  readonly etaMinutes: number | null;
  readonly etaTarget: string;

  constructor(p: {
    id: string;
    displayId: string;
    customerName: string;
    items: OrderItemModel[];
    deliveryAddress: DeliveryAddressModel;
    pricing: OrderPricingModel;
    finance: RestaurantFinanceModel;
    total: number;
    paymentMethod: string;
    paymentStatus: string;
    orderStatus: string;
    dispatchStatus: string;
    riderAccepted: boolean;
    riderName: string;
    riderPhone: string;
    riderRating: number | null;
    riderId?: string;
    customerRating?: number | null;
    customerRatingComment?: string;
    cancelledBy: string;
    cancellationReason: string;
    sendCutlery: boolean;
    note: string;
    deliveryInstructions: string;
    acceptanceDeadlineAt: Date | null;
    createdAt: Date;
    statusTimes?: Record<string, Date>;
    distanceKm?: number | null;
    durationMins?: number | null;
    etaMinutes?: number | null;
    etaTarget?: string;
  }) {
    this.id = p.id;
    this.displayId = p.displayId;
    this.customerName = p.customerName;
    this.items = p.items;
    this.deliveryAddress = p.deliveryAddress;
    this.pricing = p.pricing;
    this.finance = p.finance;
    this.total = p.total;
    this.paymentMethod = p.paymentMethod;
    this.paymentStatus = p.paymentStatus;
    this.orderStatus = p.orderStatus;
    this.dispatchStatus = p.dispatchStatus;
    this.riderAccepted = p.riderAccepted;
    this.etaMinutes = p.etaMinutes ?? null;
    this.etaTarget = p.etaTarget ?? '';
    this.riderName = p.riderName;
    this.riderId = p.riderId ?? '';
    this.riderPhone = p.riderPhone;
    this.riderRating = p.riderRating;
    this.customerRating = p.customerRating ?? null;
    this.customerRatingComment = p.customerRatingComment ?? '';
    this.cancelledBy = p.cancelledBy;
    this.cancellationReason = p.cancellationReason;
    this.sendCutlery = p.sendCutlery;
    this.note = p.note;
    this.deliveryInstructions = p.deliveryInstructions;
    this.acceptanceDeadlineAt = p.acceptanceDeadlineAt;
    this.createdAt = p.createdAt;
    this.statusTimes = p.statusTimes ?? {};
    this.distanceKm = p.distanceKm ?? null;
    this.durationMins = p.durationMins ?? null;
  }

  static fromJson(json: Record<string, any>): OrderModel {
    const user = json['userId'];
    const userMap = isMap(user) ? user : null;
    const pricing = asMap(json['pricing']);
    const payment = asMap(json['payment']);
    const dispatch = asMap(json['dispatch']);
    const deliveryAddress = asMap(json['deliveryAddress']);
    // `dispatch.deliveryPartnerId` is also filled while a rider is only being
    // OFFERED the trip (status 'assigned'), so naming them then shows a rider
    // who never took it. Only a rider who accepted (or is past pickup) counts.
    const orderStatusRaw = str(json['orderStatus'] ?? json['status']);
    const riderAccepted =
      dispatch['acceptedAt'] != null ||
      dispatch['status'] === 'accepted' ||
      ['reached_pickup', 'picked_up', 'reached_drop', 'delivered', 'completed'].includes(orderStatusRaw);
    const rider = riderAccepted ? dispatch['deliveryPartnerId'] : null;
    const riderMap = isMap(rider) ? rider : null;
    const deliveryState = asMap(json['deliveryState']);

    // statusHistory is the authoritative per-step clock; deliveryState fills in
    // the delivery milestones that don't always produce a history row.
    const statusTimes: Record<string, Date> = {};
    const history = Array.isArray(json['statusHistory']) ? json['statusHistory'] : [];
    for (const h of history) {
      if (!isMap(h)) continue;
      const to = str(h['to']);
      const at = tryParseDate(h['at']);
      if (to === '' || at == null) continue;
      if (!(to in statusTimes)) statusTimes[to] = at;
    }
    const milestones: Record<string, any> = {
      reached_pickup: deliveryState['reachedPickupAt'],
      picked_up: deliveryState['pickedUpAt'],
      reached_drop: deliveryState['reachedDropAt'],
      delivered: deliveryState['deliveredAt'],
    };
    for (const [key, value] of Object.entries(milestones)) {
      const at = tryParseDate(value);
      if (at != null && !(key in statusTimes)) statusTimes[key] = at;
    }

    const items = (Array.isArray(json['items']) ? json['items'] : []).map((e: any) => OrderItemModel.fromJson(asMap(e)));

    const restaurantRating = asMap(asMap(json['ratings'])['restaurant']);
    const duration = asNum(pricing['roadDurationMins']);
    const liveEta =
      str(asMap(json['eta'])['source']) === 'live' && (asNum(asMap(json['eta'])['minutes']) ?? 0) > 0;

    return new OrderModel({
      id: str(json['_id'] ?? json['orderMongoId']),
      displayId: str(json['order_id'] ?? json['orderId']),
      customerName: str(json['customerName'] ?? userMap?.['name'] ?? 'Customer'),
      items,
      deliveryAddress: DeliveryAddressModel.fromJson(deliveryAddress),
      pricing: OrderPricingModel.fromJson(pricing),
      finance: RestaurantFinanceModel.fromJson(isMap(json['finance']) ? json['finance'] : null, pricing),
      total: asNum(pricing['total']) ?? 0,
      paymentMethod: str(payment['method']),
      paymentStatus: str(payment['status']),
      orderStatus: str(json['orderStatus'] ?? json['status']),
      dispatchStatus: str(dispatch['status'] ?? 'unassigned'),
      riderAccepted,
      statusTimes,
      // Beside "Rider arriving", the rider's own distance; else the trip's.
      distanceKm: (liveEta ? asNum(asMap(json['eta'])['distanceKm']) : null) ?? asNum(pricing['roadDistanceKm'] ?? pricing['distanceKm']),
      durationMins: duration == null ? null : Math.trunc(duration),
      etaMinutes: (() => {
        const m = asNum(asMap(json['eta'])['minutes']);
        if (m != null && m > 0) return Math.ceil(m);
        // No live leg yet (no rider, or rider at the same spot): the order's own
        // promise — time left to estimatedDeliveryAt, else the stored etaMinutes.
        const at = Date.parse(str(json['estimatedDeliveryAt']));
        if (Number.isFinite(at)) {
          const left = Math.ceil((at - Date.now()) / 60000);
          if (left > 0) return left;
        }
        const stored = asNum(json['etaMinutes']);
        return stored == null || stored <= 0 ? null : Math.ceil(stored);
      })(),
      // The target only describes a live leg; the fallbacks above are the
      // delivery promise, so a rider already at the shop read "Rider arriving in ~16 mins".
      // An 'estimate' is the restaurant-to-customer trip, never the rider's leg.
      etaTarget: liveEta ? str(asMap(json['eta'])['target']) : '',
      riderName: str(riderMap?.['name'] ?? riderMap?.['fullName']),
      riderPhone: str(riderMap?.['phone'] ?? riderMap?.['phoneNumber']),
      riderRating: riderMap != null ? asNum(riderMap['rating']) : null,
      riderId: riderMap != null ? str(riderMap['_id'] ?? riderMap['id']) : typeof rider === 'string' ? rider : '',
      // What the customer scored THIS order, as opposed to riderRating, which
      // is the partner's lifetime average.
      customerRating: asNum(restaurantRating['rating']),
      customerRatingComment: str(restaurantRating['comment']),
      cancelledBy: str(json['cancelledBy']),
      cancellationReason: str(json['cancellationReason']),
      sendCutlery: json['sendCutlery'] === true,
      note: str(json['note']),
      deliveryInstructions: str(json['deliveryInstructions']),
      acceptanceDeadlineAt: tryParseDate(json['acceptanceDeadlineAt']),
      createdAt: tryParseDate(json['createdAt']) ?? new Date(),
    });
  }

  get isAllVeg(): boolean {
    return this.items.length > 0 && this.items.every((item) => item.isVeg);
  }
  get isCancelled(): boolean {
    return this.orderStatus.startsWith('cancelled');
  }
  /// "Delivery in ~25 mins" / "Rider arriving in ~6 mins"; null when the
  /// order is finished or the server has no estimate.
  get etaLabel(): string | null {
    if (this.isCancelled || this.orderStatus === 'delivered' || this.orderStatus === 'completed') return null;
    const mins = this.etaMinutes ?? this.durationMins;
    if (mins == null || mins <= 0) return null;
    if (this.etaTarget === 'restaurant' && this.riderAccepted) return `Rider arriving in ~${mins} mins`;
    return `Delivery in ~${mins} mins`;
  }

  get hasRider(): boolean {
    return this.riderName !== '';
  }

  /// Restaurant-facing lifecycle bucket — matches the 7 tabs on the Orders screen.
  get restaurantBucket(): string {
    if (this.isCancelled) return 'cancelled';
    switch (this.orderStatus) {
      case 'created':
      case 'confirmed':
        return 'new';
      case 'preparing':
        return 'preparing';
      case 'ready_for_pickup':
        return 'ready';
      case 'reached_pickup':
      case 'picked_up':
      case 'reached_drop':
        return 'out_for_delivery';
      case 'delivered':
        return 'completed';
      default:
        return 'other';
    }
  }
}
