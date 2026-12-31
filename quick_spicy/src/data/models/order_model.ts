import { parseAppliedCoupons, type AppliedCoupon } from './order_pricing';
import { ApiConfig } from '../../core/config/api_config';
import { asBool, asList, asString, isMap, str, tryParseDate, tryParseDouble, type Json } from './json_utils';

/**
 * Parses a money value from the API.
 *
 * Tolerates a numeric string as well as a number: `as num?` returns null for
 * "70", which would zero a real charge and hide it from the bill.
 */
function _money(value: unknown): number {
  if (typeof value === 'number') return value;
  return tryParseDouble(value != null ? str(value) : '') ?? 0.0;
}

/**
 * Parses an optional number from the API.
 *
 * Same reason as [_money]: Prisma serializes `Decimal` columns as strings, so
 * `as num?` throws on "4.5" and aborts the whole parse. Returns null only when
 * the value is genuinely absent or non-numeric.
 */
function _numOrNull(value: unknown): number | null {
  if (typeof value === 'number') return value;
  return tryParseDouble(value != null ? str(value) : '');
}

function _intOrNull(value: unknown): number | null {
  const n = _numOrNull(value);
  return n == null ? null : Math.trunc(n);
}

function _clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

/** Dart `double.parse(x.toStringAsFixed(2))`. */
function _fixed2(v: number): number {
  return parseFloat(v.toFixed(2));
}

/**
 * The restaurant's address as the API actually sends it.
 *
 * `address` is absent on the populated `restaurantId` of an order — only
 * `area` and `city` come through — so reading `address` alone always produced
 * an empty string and left the UI showing filler text.
 */
function _restaurantAddress(restaurant: Json): string {
  const direct = str(restaurant['address'] ?? restaurant['restaurantAddress'] ?? '').trim();
  if (direct.length > 0) return direct;

  const parts: string[] = [];
  for (const key of ['area', 'city', 'state']) {
    const value = str(restaurant[key] ?? '').trim();
    // 'Banda, Banda' helps nobody — area and city are often the same town.
    if (value.length > 0 && !parts.includes(value)) parts.push(value);
  }
  return parts.join(', ');
}

export interface OrderItemParams {
  itemId: string;
  name: string;
  price: number;
  quantity: number;
  imageUrl?: string;
  isVeg?: boolean;
  variants?: string[];
  addons?: string[];
  /** Catalog ids of the chosen size / add-ons, so a reorder finds them even if renamed. */
  variantId?: string;
  addonIds?: string[];
  cookingInstructions?: string;
  specialNotes?: string;
}

/** One line item on a placed order. */
export class OrderItem {
  readonly itemId: string;
  readonly name: string;
  readonly price: number;
  readonly quantity: number;
  readonly imageUrl: string;
  readonly isVeg: boolean;
  readonly variants: string[];
  readonly addons: string[];
  readonly variantId: string;
  readonly addonIds: string[];
  readonly cookingInstructions: string;
  readonly specialNotes: string;

  constructor(p: OrderItemParams) {
    this.itemId = p.itemId;
    this.name = p.name;
    this.price = p.price;
    this.quantity = p.quantity;
    this.imageUrl = p.imageUrl ?? '';
    this.isVeg = p.isVeg ?? false;
    this.variants = p.variants ?? [];
    this.addons = p.addons ?? [];
    this.variantId = p.variantId ?? '';
    this.addonIds = p.addonIds ?? [];
    this.cookingInstructions = p.cookingInstructions ?? '';
    this.specialNotes = p.specialNotes ?? '';
  }

  /**
   * This line's contribution to the bill — never re-derive `price * quantity`
   * at call sites, so every screen agrees on the same number.
   */
  get lineTotal(): number {
    return this.price * this.quantity;
  }

  /**
   * A variant/add-on list entry as either a bare name string or `{name,
   * price, ...}` — never stringify a raw Map, which renders as garbage in
   * the UI.
   */
  private static _optionName(entry: unknown): string {
    if (isMap(entry)) return str(entry['name'] ?? entry['title'] ?? '');
    return str(entry);
  }

  static fromApi(json: Json): OrderItem {
    return new OrderItem({
      itemId: str(json['itemId'] ?? ''),
      name: str(json['name'] ?? ''),
      price: _numOrNull(json['price']) ?? 0.0,
      quantity: _intOrNull(json['quantity']) ?? 1,
      imageUrl: ApiConfig.resolveMedia(asString(json['image'])),
      isVeg: asBool(json['isVeg']) ?? false,
      // The server stores the chosen size as a single `variantName`
      // ("Full", "Large"); older payloads sent a `variants` list.
      variants:
        asList(json['variants'] ?? json['selectedVariants'])
          ?.map((e) => OrderItem._optionName(e))
          .filter((n) => n.length > 0) ??
        [OrderItem._optionName(json['variantName'] ?? json['variant'] ?? '')].filter((n) => n.length > 0),
      addons:
        asList(json['addons'] ?? json['selectedAddons'])
          ?.map((e) => OrderItem._optionName(e))
          .filter((n) => n.length > 0) ?? [],
      variantId: str(json['variantId'] ?? ''),
      addonIds:
        asList(json['addons'] ?? json['selectedAddons'])
          ?.map((e) => (isMap(e) ? str(e['addonId'] ?? e['id'] ?? e['_id'] ?? '') : ''))
          .filter((n) => n.length > 0) ?? [],
      cookingInstructions: str(json['cookingInstructions'] ?? ''),
      specialNotes: str(json['specialNotes'] ?? ''),
    });
  }
}

/** One entry of the order's audit trail. */
export class OrderStatusEvent {
  readonly at: Date | null;
  readonly byRole: string;
  readonly from: string;
  readonly to: string;
  readonly note: string;

  constructor(p: { at?: Date | null; byRole?: string; from?: string; to?: string; note?: string } = {}) {
    this.at = p.at ?? null;
    this.byRole = p.byRole ?? '';
    this.from = p.from ?? '';
    this.to = p.to ?? '';
    this.note = p.note ?? '';
  }

  static fromApi(json: Json): OrderStatusEvent {
    const raw = json['at'] != null ? str(json['at']) : null;
    return new OrderStatusEvent({
      at: raw == null ? null : tryParseDate(raw),
      byRole: str(json['byRole'] ?? ''),
      from: str(json['from'] ?? ''),
      to: str(json['to'] ?? ''),
      note: str(json['note'] ?? ''),
    });
  }
}

/** One stage in the dynamic order timeline the tracking screen renders. */
export class OrderStage {
  readonly status: string;
  readonly label: string;
  readonly isCompleted: boolean;
  readonly isCurrent: boolean;
  readonly at: Date | null;

  constructor(p: { status: string; label: string; isCompleted: boolean; isCurrent: boolean; at?: Date | null }) {
    this.status = p.status;
    this.label = p.label;
    this.isCompleted = p.isCompleted;
    this.isCurrent = p.isCurrent;
    this.at = p.at ?? null;
  }

  get isReached(): boolean {
    return this.isCompleted || this.isCurrent;
  }
}

/**
 * `order.eta` from `GET /food/orders/:id` — recomputed server-side from the
 * rider's live position (distance-based, not a Directions call, so it's
 * cheap to poll/refresh on every read).
 */
export class OrderEta {
  readonly minutes: number | null;

  /**
   * Minutes until it reaches the customer, kitchen and ride included — set by
   * the server even before a rider is assigned.
   */
  readonly minutesToDoor: number | null;
  readonly distanceKm: number | null;

  /** `live` (from rider GPS) | `estimate` (no GPS yet) | `completed` | `unavailable`. */
  readonly source: string;

  /**
   * `restaurant` — rider still collecting the food; `customer` — rider has
   * it and is on the way to you.
   */
  readonly target: string | null;

  constructor(
    p: {
      minutes?: number | null;
      minutesToDoor?: number | null;
      distanceKm?: number | null;
      source?: string;
      target?: string | null;
    } = {},
  ) {
    this.minutes = p.minutes ?? null;
    this.minutesToDoor = p.minutesToDoor ?? null;
    this.distanceKm = p.distanceKm ?? null;
    this.source = p.source ?? 'unavailable';
    this.target = p.target ?? null;
  }

  static fromApi(json: Json | null | undefined): OrderEta {
    if (json == null) return new OrderEta();
    return new OrderEta({
      minutes: _intOrNull(json['minutes']),
      minutesToDoor: _intOrNull(json['minutesToDoor']),
      distanceKm: _numOrNull(json['distanceKm']),
      source: str(json['source'] ?? 'unavailable'),
      target: json['target'] != null ? str(json['target']) : null,
    });
  }
}

/** The rider assigned to an order. */
export class DeliveryPartner {
  readonly id: string;
  readonly name: string;
  readonly phone: string;
  readonly rating: number;

  /**
   * Absolute photo URL. The single-order read populates `profileImage`/`avatar`
   * on the rider; the list read does not, so this can be empty.
   */
  readonly photoUrl: string;

  /**
   * Aggregate ratings count — the only "experience" figure the backend
   * exposes (there is no total-deliveries field).
   */
  readonly totalRatings: number;

  /**
   * Vehicle fields. Not yet populated by the order read (BACKEND_CHANGES
   * P1.1) — empty until the backend selects them, so the UI shows a
   * "Backend implementation pending" badge instead of a blank row.
   */
  readonly vehicleType: string;
  readonly vehicleNumber: string;

  constructor(p: {
    id: string;
    name: string;
    phone: string;
    rating?: number;
    photoUrl?: string;
    totalRatings?: number;
    vehicleType?: string;
    vehicleNumber?: string;
  }) {
    this.id = p.id;
    this.name = p.name;
    this.phone = p.phone;
    this.rating = p.rating ?? 0;
    this.photoUrl = p.photoUrl ?? '';
    this.totalRatings = p.totalRatings ?? 0;
    this.vehicleType = p.vehicleType ?? '';
    this.vehicleNumber = p.vehicleNumber ?? '';
  }

  get hasPhone(): boolean {
    return this.phone.trim().length > 0;
  }
  get hasVehicleInfo(): boolean {
    return this.vehicleType.trim().length > 0 || this.vehicleNumber.trim().length > 0;
  }

  static fromApi(json: Json): DeliveryPartner {
    const image = json['profileImage'] ?? json['profilePhoto'] ?? json['avatar'];
    const imageUrl = isMap(image) ? asString(image['url']) : asString(image);
    return new DeliveryPartner({
      id: str(json['_id'] ?? ''),
      name: str(json['name'] ?? json['fullName'] ?? ''),
      phone: str(json['phone'] ?? json['phoneNumber'] ?? ''),
      rating: _numOrNull(json['rating']) ?? 0,
      photoUrl: ApiConfig.resolveMedia(imageUrl),
      totalRatings: _intOrNull(json['totalRatings']) ?? 0,
      vehicleType: str(json['vehicleType'] ?? json['vehicleName'] ?? ''),
      vehicleNumber: str(json['vehicleNumber'] ?? ''),
    });
  }
}

export interface OrderModelParams {
  id: string;
  orderNumber: string;
  orderStatus: string;
  currentPhase?: string;
  dispatchStatus?: string;
  restaurantId?: string;
  restaurantName?: string;
  restaurantImage?: string;
  restaurantAddress?: string;
  restaurantRating?: number;
  restaurantIsOpen?: boolean;
  restaurantIsVerified?: boolean;
  items?: OrderItem[];
  total?: number;
  itemTotal?: number;
  addonTotal?: number;
  packingCharge?: number;
  platformFee?: number;
  deliveryCharge?: number;
  taxes?: number;
  itemTax?: number;
  deliveryFeeGst?: number;
  gstRate?: number;
  deliveryFeeGstRate?: number;
  couponDiscount?: number;
  /** Each offer used, so the bill can name them. */
  appliedOffers?: AppliedCoupon[];
  walletUsed?: number;
  rewardDiscount?: number;
  driverTip?: number;
  /** Paise left off so the total is whole rupees. */
  roundOff?: number;
  currency?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  refundStatus?: string;
  transactionId?: string;
  paymentTime?: Date | null;
  refundAmount?: number;
  /** Each refund movement: where it went (wallet / original source), amount and state. */
  refundLegs?: { refundTo: string; amount: number; status: string }[];
  deliveryPartner?: DeliveryPartner | null;
  riderLat?: number | null;
  riderLng?: number | null;
  restaurantLat?: number | null;
  restaurantLng?: number | null;
  dropLat?: number | null;
  dropLng?: number | null;
  roadDistanceKm?: number | null;
  roadDurationMins?: number | null;
  eta?: OrderEta;
  delay?: OrderDelay | null;
  dropOtpRequired?: boolean;
  dropOtpVerified?: boolean;
  statusHistory?: OrderStatusEvent[];
  cancellationReason?: string;
  cancelledBy?: string;
  createdAt?: Date | null;
  deliveredAt?: Date | null;
  acceptanceDeadlineAt?: Date | null;
  deliveryAddress?: string;
  customerName?: string;
  customerPhone?: string;
  landmark?: string;
  isForSomeoneElse?: boolean;
  recipientName?: string;
  recipientPhone?: string;
  foodRating?: number;
  deliveryRating?: number;
  foodRatingComment?: string;
  deliveryRatingComment?: string;
}

/**
 * A placed order, normalized from every `/food/orders` endpoint.
 *
 * Three independent status axes exist and answer different questions:
 *  * [orderStatus]   — the order's lifecycle (drives the stepper)
 *  * [currentPhase]  — the rider's leg (drives map copy)
 *  * [dispatchStatus] — whether a rider is assigned at all
 */
/** `order.delay`: why the order is late and the new arrival time told to the customer. */
export interface OrderDelay {
  reasonLabel: string;
  note: string;
  extraMinutes: number;
  newEta: Date | null;
}

export class OrderModel {
  readonly id: string;
  readonly orderNumber: string;
  readonly orderStatus: string;
  readonly currentPhase: string;
  readonly dispatchStatus: string;

  readonly restaurantId: string;
  readonly restaurantName: string;
  readonly restaurantImage: string;
  readonly restaurantAddress: string;
  readonly restaurantRating: number;
  readonly restaurantIsOpen: boolean;
  readonly restaurantIsVerified: boolean;

  readonly items: OrderItem[];
  readonly total: number;
  readonly itemTotal: number;
  readonly addonTotal: number;
  readonly packingCharge: number;
  readonly platformFee: number;
  readonly deliveryCharge: number;
  readonly taxes: number;
  readonly itemTax: number;
  readonly deliveryFeeGst: number;
  readonly gstRate: number;
  readonly deliveryFeeGstRate: number;
  readonly couponDiscount: number;
  readonly appliedOffers: AppliedCoupon[];
  readonly walletUsed: number;
  readonly rewardDiscount: number;
  readonly driverTip: number;
  readonly roundOff: number;
  readonly currency: string;

  readonly paymentMethod: string;
  readonly paymentStatus: string;
  readonly refundStatus: string;
  readonly transactionId: string;
  readonly paymentTime: Date | null;
  readonly refundAmount: number;
  readonly refundLegs: { refundTo: string; amount: number; status: string }[];

  readonly deliveryPartner: DeliveryPartner | null;
  readonly riderLat: number | null;
  readonly riderLng: number | null;
  readonly restaurantLat: number | null;
  readonly restaurantLng: number | null;
  readonly dropLat: number | null;
  readonly dropLng: number | null;

  readonly roadDistanceKm: number | null;
  readonly roadDurationMins: number | null;
  readonly eta: OrderEta;
  /** Set once the rider/admin reported the order running late (or the server's late notice went out). */
  readonly delay: OrderDelay | null;

  readonly dropOtpRequired: boolean;
  readonly dropOtpVerified: boolean;

  readonly statusHistory: OrderStatusEvent[];
  readonly cancellationReason: string;
  readonly cancelledBy: string;

  readonly createdAt: Date | null;
  readonly deliveredAt: Date | null;

  /**
   * When the restaurant's acceptance window closes — the only backend signal
   * for "estimated confirmation time" while the order sits in `created`.
   */
  readonly acceptanceDeadlineAt: Date | null;

  readonly deliveryAddress: string;
  readonly customerName: string;
  readonly customerPhone: string;
  readonly landmark: string;
  readonly isForSomeoneElse: boolean;
  readonly recipientName: string;
  readonly recipientPhone: string;

  readonly foodRating: number;
  readonly deliveryRating: number;
  readonly foodRatingComment: string;
  readonly deliveryRatingComment: string;

  constructor(p: OrderModelParams) {
    this.id = p.id;
    this.orderNumber = p.orderNumber;
    this.orderStatus = p.orderStatus;
    this.currentPhase = p.currentPhase ?? '';
    this.dispatchStatus = p.dispatchStatus ?? '';
    this.restaurantId = p.restaurantId ?? '';
    this.restaurantName = p.restaurantName ?? '';
    this.restaurantImage = p.restaurantImage ?? '';
    this.restaurantAddress = p.restaurantAddress ?? '';
    this.restaurantRating = p.restaurantRating ?? 0.0;
    this.restaurantIsOpen = p.restaurantIsOpen ?? false;
    this.restaurantIsVerified = p.restaurantIsVerified ?? false;
    this.items = p.items ?? [];
    this.total = p.total ?? 0;
    this.itemTotal = p.itemTotal ?? 0;
    this.addonTotal = p.addonTotal ?? 0;
    this.packingCharge = p.packingCharge ?? 0;
    this.platformFee = p.platformFee ?? 0;
    this.deliveryCharge = p.deliveryCharge ?? 0;
    this.taxes = p.taxes ?? 0;
    this.itemTax = p.itemTax ?? 0;
    this.deliveryFeeGst = p.deliveryFeeGst ?? 0;
    // 0 = the server sent no rate; screens then show the tax without a percentage.
    this.gstRate = p.gstRate ?? 0;
    this.deliveryFeeGstRate = p.deliveryFeeGstRate ?? 0;
    this.couponDiscount = p.couponDiscount ?? 0;
    this.appliedOffers = p.appliedOffers ?? [];
    this.walletUsed = p.walletUsed ?? 0;
    this.rewardDiscount = p.rewardDiscount ?? 0;
    this.driverTip = p.driverTip ?? 0;
    this.roundOff = p.roundOff ?? 0;
    this.currency = p.currency ?? 'INR';
    this.paymentMethod = p.paymentMethod ?? '';
    this.paymentStatus = p.paymentStatus ?? '';
    this.refundStatus = p.refundStatus ?? 'none';
    this.transactionId = p.transactionId ?? '';
    this.paymentTime = p.paymentTime ?? null;
    this.refundAmount = p.refundAmount ?? 0;
    this.refundLegs = p.refundLegs ?? [];
    this.deliveryPartner = p.deliveryPartner ?? null;
    this.riderLat = p.riderLat ?? null;
    this.riderLng = p.riderLng ?? null;
    this.restaurantLat = p.restaurantLat ?? null;
    this.restaurantLng = p.restaurantLng ?? null;
    this.dropLat = p.dropLat ?? null;
    this.dropLng = p.dropLng ?? null;
    this.roadDistanceKm = p.roadDistanceKm ?? null;
    this.roadDurationMins = p.roadDurationMins ?? null;
    this.eta = p.eta ?? new OrderEta();
    this.delay = p.delay ?? null;
    this.dropOtpRequired = p.dropOtpRequired ?? false;
    this.dropOtpVerified = p.dropOtpVerified ?? false;
    this.statusHistory = p.statusHistory ?? [];
    this.cancellationReason = p.cancellationReason ?? '';
    this.cancelledBy = p.cancelledBy ?? '';
    this.createdAt = p.createdAt ?? null;
    this.deliveredAt = p.deliveredAt ?? null;
    this.acceptanceDeadlineAt = p.acceptanceDeadlineAt ?? null;
    this.deliveryAddress = p.deliveryAddress ?? '';
    this.customerName = p.customerName ?? '';
    this.customerPhone = p.customerPhone ?? '';
    this.landmark = p.landmark ?? '';
    this.isForSomeoneElse = p.isForSomeoneElse ?? false;
    this.recipientName = p.recipientName ?? '';
    this.recipientPhone = p.recipientPhone ?? '';
    this.foodRating = p.foodRating ?? 0.0;
    this.deliveryRating = p.deliveryRating ?? 0.0;
    this.foodRatingComment = p.foodRatingComment ?? '';
    this.deliveryRatingComment = p.deliveryRatingComment ?? '';
  }

  private static readonly _activeStatuses = new Set<string>([
    'pending',
    'placed',
    'created',
    'waiting',
    'accepted',
    'confirmed',
    'preparing',
    'ready',
    'ready_for_pickup',
    'reached_pickup',
    'picked_up',
    'out_for_delivery',
    'en_route_to_delivery',
    'reached_drop',
    'at_drop',
    'arriving_soon',
  ]);

  private static readonly _terminal = new Set<string>([
    'delivered',
    'completed',
    'cancelled',
    'cancelled_by_user',
    'cancelled_by_restaurant',
    'cancelled_by_admin',
    'rejected',
    'failed',
    'expired',
    'pending_payment',
  ]);

  /**
   * Each side is rated independently — the partner from the delivered screen,
   * the restaurant from order history — and `PATCH .../ratings` rejects a
   * second submission per side, so they are tracked separately.
   */
  get hasRatedRestaurant(): boolean {
    return this.foodRating > 0;
  }
  get hasRatedDelivery(): boolean {
    return this.deliveryRating > 0;
  }

  /**
   * The bill's "Item Total" row: the backend-computed subtotal, falling back
   * to summing item lines only for the rare order predating that field.
   * Single source of truth — every bill/summary screen reads this instead of
   * re-deriving it.
   */
  get effectiveItemTotal(): number {
    return this.itemTotal > 0 ? this.itemTotal : this.items.reduce((sum, item) => sum + item.lineTotal, 0);
  }

  /** Off the delivery fee by free-delivery offers; [deliveryCharge] is after it. */
  get deliveryDiscount(): number {
    return this.appliedOffers.reduce((sum, o) => sum + o.deliveryDiscount, 0);
  }

  get isActive(): boolean {
    return (
      OrderModel._activeStatuses.has(this.orderStatus) ||
      (this.orderStatus.length > 0 && !OrderModel._terminal.has(this.orderStatus))
    );
  }
  /**
   * Money actually went back: a refund amount or a refund leg above 0. A status
   * alone is not enough — unpaid COD cancels carry one with nothing refunded (QA 164).
   */
  get hasRefund(): boolean {
    return this.refundAmount > 0 || this.refundLegs.some((l) => l.amount > 0);
  }

  get isCancelled(): boolean {
    return this.orderStatus.startsWith('cancelled');
  }
  get isDelivered(): boolean {
    return this.orderStatus === 'delivered';
  }

  /**
   * True while the order sits with the restaurant, before it has accepted or
   * rejected — the "waiting for confirmation" phase.
   */
  get isAwaitingAcceptance(): boolean {
    return this.orderStatus === 'created';
  }

  /**
   * "Usually confirmed within Xm Ys", derived from the backend's own
   * acceptance window — never a guessed number.
   */
  get confirmationEtaLabel(): string | null {
    const deadline = this.acceptanceDeadlineAt;
    if (!this.isAwaitingAcceptance || deadline == null) return null;
    const remaining = deadline.getTime() - Date.now();
    if (remaining < 0) return 'Confirming any moment now';
    const mins = Math.trunc(remaining / 60000);
    const secs = Math.trunc(remaining / 1000) % 60;
    if (mins <= 0) return `Confirming within ${secs}s`;
    return `Usually confirmed within ${mins}m ${secs}s`;
  }

  /** How long after placing an order the customer may cancel it (ms; Dart: 1 minute). */
  static readonly cancelWindow: number = 60 * 1000;

  /** Time left to cancel in ms, for the countdown; zero once it has run out. */
  get cancelTimeLeft(): number {
    const placed = this.createdAt;
    if (placed == null) return 0;
    const left = placed.getTime() + OrderModel.cancelWindow - Date.now();
    return left < 0 ? 0 : left;
  }

  /**
   * Within the first minute, and only until the restaurant accepts — the
   * backend rejects it after either.
   */
  get canCancel(): boolean {
    return this.isActive && this.orderStatus === 'created' && this.cancelTimeLeft > 0;
  }

  /** Who the food goes to: the receiver on an order for someone else, else the account holder. */
  get receiverName(): string {
    return this.isForSomeoneElse && this.recipientName.length > 0 ? this.recipientName : this.customerName;
  }

  get hasRider(): boolean {
    return this.deliveryPartner != null && this.dispatchStatus === 'accepted';
  }
  get showDropOtp(): boolean {
    return this.dropOtpRequired && !this.dropOtpVerified;
  }

  /**
   * The live map is shown only once the food is on its way — i.e. after the
   * rider has picked it up, per the tracking spec. Derived from both status
   * axes so either advancing turns it on.
   */
  get isOutForDelivery(): boolean {
    return (
      ['picked_up', 'reached_drop'].includes(this.orderStatus) ||
      ['en_route_to_delivery', 'at_drop'].includes(this.currentPhase)
    );
  }

  /**
   * Human-readable stage label. Kept here so list, detail and tracking all
   * render the same wording.
   */
  get statusLabel(): string {
    switch (this.orderStatus) {
      case 'pending_payment':
        return 'Awaiting payment';
      case 'created':
        return 'Order placed';
      case 'confirmed':
        return 'Confirmed';
      case 'preparing':
        return 'Preparing your food';
      case 'ready_for_pickup':
        return 'Food is ready';
      case 'reached_pickup':
        return 'Rider at restaurant';
      case 'picked_up':
        return 'On the way';
      case 'reached_drop':
        return 'Rider has arrived';
      case 'delivered':
        return 'Delivered';
      case 'cancelled_by_user':
        return 'Cancelled by you';
      case 'cancelled_by_restaurant':
        return 'Cancelled by restaurant';
      case 'cancelled_by_admin':
        return 'Cancelled';
      default:
        return this.orderStatus;
    }
  }

  /**
   * ETA line, e.g. "Arriving in 18 mins". Built from [etaMinutes] -- the one
   * number the tracking page shows too -- so the success page, the floating
   * card, order details and tracking never disagree (QA #134). "~" marks the
   * app's own estimate (no server ETA yet). Never invents a number.
   */
  get etaLabel(): string | null {
    if (this.isDelivered || this.isCancelled || this.eta.source === 'completed') return null;
    const mins = this.etaMinutes;
    if (mins == null) return 'Calculating...';
    return `Arriving in ${this.etaIsEstimate ? '~' : ''}${mins} min${mins === 1 ? '' : 's'}`;
  }

  /**
   * Rough minutes to the door before any rider is on the order: kitchen time
   * plus the restaurant → customer ride.
   *
   * ponytail: kitchen time is a flat [_prepMinutes] counted from acceptance,
   * and the ride is straight-line distance × road factor at city speed (the
   * server's own ETA uses the same factors). Swap in the server's ETA once it
   * sends one before a rider is assigned.
   */
  get estimatedMinutes(): number | null {
    if (this.isDelivered || this.isCancelled) return null;
    const ride = this._rideMinutes;
    if (ride == null) return null;
    const firstConfirmed =
      this.statusHistory
        .filter((e) => e.to === 'confirmed')
        .map((e) => e.at)
        .find((d): d is Date => d != null) ?? null;
    const accepted = firstConfirmed ?? (this.orderStatus === 'created' ? null : this.createdAt);
    let kitchen = OrderModel._prepMinutes;
    if (accepted != null) {
      kitchen -= Math.trunc((Date.now() - accepted.getTime()) / 60000);
    }
    if (['ready_for_pickup', 'reached_pickup'].includes(this.orderStatus)) {
      kitchen = 0;
    }
    // A late kitchen still leaves a few minutes, never "0 mins".
    return ride + Math.max(kitchen, 5);
  }

  /** Minutes to the door: the server's live ETA, else [estimatedMinutes]. */
  get etaMinutes(): number | null {
    const door = this.eta.minutesToDoor;
    const live = this.eta.minutes;
    const base =
      door != null && door > 0
        ? door
        : live != null && live > 0 && this.eta.target !== 'restaurant'
          ? live
          : this.estimatedMinutes;
    // Once the order is reported late, never promise sooner than the new
    // arrival time the customer was told ("1 min" next to "arriving 7:03").
    const told = this.delay?.newEta;
    if (told == null || !this.isActive) return base;
    const untilTold = Math.ceil((told.getTime() - Date.now()) / 60000);
    return untilTold > 0 ? Math.max(base ?? 0, untilTold) : base;
  }

  /** [etaMinutes] is the app's own estimate, not the server's. */
  get etaIsEstimate(): boolean {
    return (
      !((this.eta.minutesToDoor ?? 0) > 0) && !((this.eta.minutes ?? 0) > 0 && this.eta.target !== 'restaurant')
    );
  }

  private static readonly _prepMinutes = 15;

  /**
   * Restaurant coordinates by restaurant id, for orders whose payload leaves
   * the restaurant's location out (the live server's list and detail both
   * do). Filled by the active-order viewmodel from the restaurant API.
   * Values are `[lat, lng]` (Dart record `(double, double)`).
   * ponytail: process-wide cache; drop it once orders carry the location.
   */
  static readonly restaurantLocations: Record<string, [number, number]> = {};

  private get _rideMinutes(): number | null {
    const road = this.roadDurationMins;
    if (road != null && road > 0) return road;
    const known = OrderModel.restaurantLocations[this.restaurantId];
    const lat1 = this.restaurantLat ?? known?.[0] ?? null,
      lng1 = this.restaurantLng ?? known?.[1] ?? null;
    const lat2 = this.dropLat,
      lng2 = this.dropLng;
    if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) {
      return null;
    }
    const r = 6371.0;
    const rad = (d: number) => (d * Math.PI) / 180;
    const dLat = rad(lat2 - lat1),
      dLng = rad(lng2 - lng1);
    const a =
      Math.pow(Math.sin(dLat / 2), 2) + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.pow(Math.sin(dLng / 2), 2);
    const km = 2 * r * Math.asin(Math.sqrt(a)) * 1.3; // road factor
    return Math.max(1, Math.ceil((km / 20) * 60)); // ~20 km/h in town
  }

  /**
   * A number-first version of [etaLabel] for tight spaces (the floating
   * active-order card) — "27 min" instead of a full sentence.
   */
  get compactEtaLabel(): string | null {
    if (this.isDelivered || this.isCancelled) return null;
    const mins = this.etaMinutes;
    if (mins == null || mins <= 0) return null;
    return `${this.etaIsEstimate ? '~' : ''}${mins} min${mins === 1 ? '' : 's'}`;
  }

  get distanceLabel(): string | null {
    const km = this.eta.distanceKm ?? this.roadDistanceKm;
    if (km == null || km <= 0) return null;
    return `${km.toFixed(1)} km away`;
  }

  /**
   * The order's happy-path lifecycle, in order. Cancellations are terminal and
   * handled separately, so they are not part of the stepper.
   */
  private static readonly _lifecycle: string[] = [
    'created',
    'confirmed',
    'preparing',
    'ready_for_pickup',
    'reached_pickup',
    'picked_up',
    'reached_drop',
    'delivered',
  ];

  /**
   * A dynamic timeline the UI renders without hardcoding stages.
   *
   * Each stage's completion is derived from where [orderStatus] sits in the
   * lifecycle, and its timestamp (when present) from [statusHistory] — so a
   * backend that adds a new status still renders in the right place via
   * [statusLabel], and unknown statuses simply append.
   */
  get timeline(): OrderStage[] {
    // Where the current status sits. `pending_payment` maps before `created`.
    const currentIndex = OrderModel._lifecycle.indexOf(this.orderStatus);

    const timeFor = (status: string): Date | null => {
      for (const e of this.statusHistory) {
        if (e.to === status) return e.at;
      }
      return null;
    };

    const stages: OrderStage[] = [];
    for (let i = 0; i < OrderModel._lifecycle.length; i++) {
      const status = OrderModel._lifecycle[i];
      const reached = currentIndex >= 0 && i <= currentIndex;
      stages.push(
        new OrderStage({
          status: status,
          label: OrderModel._labelFor(status),
          isCompleted: reached && status !== this.orderStatus,
          isCurrent: status === this.orderStatus,
          at: timeFor(status),
        }),
      );
    }
    return stages;
  }

  private static _labelFor(status: string): string {
    switch (status) {
      case 'created':
        return 'Order placed';
      case 'confirmed':
        return 'Order confirmed';
      case 'preparing':
        return 'Preparing your food';
      case 'ready_for_pickup':
        return 'Food is ready';
      case 'reached_pickup':
        return 'Rider at restaurant';
      case 'picked_up':
        return 'Order picked up';
      case 'reached_drop':
        return 'Arriving at your door';
      case 'delivered':
        return 'Delivered';
      default:
        return status;
    }
  }

  private static _coord(list: unknown, index: number): number | null {
    if (Array.isArray(list) && list.length > index) {
      return _numOrNull(list[index]);
    }
    return null;
  }

  static fromApi(json: Json): OrderModel {
    // restaurantId is populated to an object on read, but a bare id elsewhere.
    const restaurant = json['restaurantId'];
    const restaurantMap: Json = isMap(restaurant) ? restaurant : {};

    const mapOf = (v: unknown): Json => (isMap(v) ? v : {});
    const pricing = mapOf(json['pricing']);
    const payment = mapOf(json['payment']);
    const dispatch = mapOf(json['dispatch']);
    const deliveryState = mapOf(json['deliveryState']);
    const address = mapOf(json['deliveryAddress']);
    const ratings = mapOf(json['ratings']);
    const restaurantRatingMap: Json | null = isMap(ratings['restaurant']) ? ratings['restaurant'] : null;
    const deliveryRatingMap: Json | null = isMap(ratings['deliveryPartner']) ? ratings['deliveryPartner'] : null;

    const partner =
      dispatch['deliveryPartnerId'] ??
      dispatch['deliveryPartner'] ??
      json['deliveryPartner'] ??
      json['deliveryPartnerId'] ??
      json['driver'];
    const currentLocation: Json | null = isMap(deliveryState['currentLocation'])
      ? deliveryState['currentLocation']
      : null;

    const verification = json['deliveryVerification'];
    const dropOtp: Json = isMap(verification) && isMap(verification['dropOtp']) ? verification['dropOtp'] : {};

    const created = json['createdAt'] != null ? str(json['createdAt']) : null;
    const delivered = json['deliveredAt'] != null ? str(json['deliveredAt']) : null;
    const acceptanceDeadline = json['acceptanceDeadlineAt'] != null ? str(json['acceptanceDeadlineAt']) : null;

    const refund = isMap(payment['refund']) ? payment['refund'] : null;
    const restaurantLocation = isMap(restaurantMap['location']) ? restaurantMap['location'] : null;
    const addressLocation = isMap(address['location']) ? address['location'] : null;

    const subtotal = _money(pricing['subtotal'] ?? pricing['itemTotal']);
    const tax = _money(pricing['tax']);
    const taxSum = _money(pricing['tax']) + _money(pricing['deliveryFeeGst']) + _money(pricing['taxes']);
    const estimatedItemTax = _clamp(_fixed2(subtotal * 0.05), 0.0, taxSum);

    const recipient = isMap(json['recipient']) ? json['recipient'] : {};
    const isForSomeone =
      asBool(json['isForSomeoneElse']) ??
      asBool(json['orderForSomeoneElse']) ??
      (str(recipient['name'] ?? json['recipientName'] ?? '').length > 0);
    const recName = str(json['recipientName'] ?? recipient['name'] ?? '');
    const recPhone = str(json['recipientPhone'] ?? recipient['phone'] ?? '');

    return new OrderModel({
      id: str(json['_id'] ?? json['orderMongoId'] ?? ''),
      orderNumber: str(json['order_id'] ?? json['orderId'] ?? ''),
      orderStatus: str(json['orderStatus'] ?? json['status'] ?? ''),
      currentPhase: str(deliveryState['currentPhase'] ?? ''),
      dispatchStatus: str(dispatch['status'] ?? json['dispatchStatus'] ?? ''),
      restaurantId: str(restaurantMap['_id'] ?? restaurant ?? ''),
      restaurantName: str(restaurantMap['restaurantName'] ?? ''),
      restaurantImage: ApiConfig.resolveMedia(asString(restaurantMap['profileImage'])),
      restaurantAddress: _restaurantAddress(restaurantMap),
      restaurantRating: _numOrNull(restaurantMap['rating']) ?? 0.0,
      restaurantIsOpen: asBool(restaurantMap['isOpen']) ?? false,
      restaurantIsVerified: asBool(restaurantMap['isVerified']) ?? false,
      items: (asList(json['items']) ?? []).filter(isMap).map((e) => OrderItem.fromApi(e)),
      total: _money(pricing['total']),
      // These read the keys the API ACTUALLY sends.
      //
      // Every one of them was previously looking for a name the server does not
      // use — itemTotal for subtotal, packingCharge for packagingFee,
      // deliveryCharge for deliveryFee, taxes for tax — so each resolved to 0.
      // Only platformFee and total happened to match, which is why a bill would
      // show a real total of 227 above a breakdown that added up to 137, with a
      // charged 70 delivery fee proudly labelled FREE.
      //
      // The legacy names are kept as fallbacks in case any other endpoint or an
      // older cached payload still uses them.
      itemTotal: subtotal,
      addonTotal: _money(pricing['addonTotal']),
      packingCharge: _money(pricing['packagingFee'] ?? pricing['packingCharge']),
      platformFee: _money(pricing['platformFee']),
      deliveryCharge: _money(pricing['deliveryFee'] ?? pricing['deliveryCharge']),
      // Two separate tax lines server-side: tax on the food, and GST on the
      // delivery fee. Both are charged, so both belong in the tax row rather than
      // silently disappearing from the bill.
      taxes: taxSum,
      itemTax: tax > 0 ? tax : estimatedItemTax,
      deliveryFeeGst:
        tax > 0 ? _money(pricing['deliveryFeeGst']) + _money(pricing['taxes']) : _fixed2(taxSum - estimatedItemTax),
      gstRate: _money(pricing['gstRate']),
      deliveryFeeGstRate: _money(pricing['deliveryFeeGstRate']),
      couponDiscount: _money(pricing['discount'] ?? pricing['couponDiscount']),
      appliedOffers: parseAppliedCoupons(pricing['appliedOffers']),
      walletUsed: _money(pricing['walletUsed'] ?? pricing['walletDiscount']),
      rewardDiscount: _money(pricing['rewardDiscount']),
      driverTip: _money(pricing['tip'] ?? pricing['driverTip'] ?? pricing['deliveryTip'] ?? json['tipAmount']),
      roundOff: _money(pricing['roundOff']),
      currency: str(pricing['currency'] ?? 'INR'),
      paymentMethod: str(payment['method'] ?? ''),
      paymentStatus: str(payment['status'] ?? ''),
      refundStatus: str(refund?.['status'] ?? 'none'),
      transactionId: str(payment['transactionId'] ?? ''),
      paymentTime:
        payment['time'] != null
          ? tryParseDate(str(payment['time']))
          : payment['createdAt'] != null
            ? tryParseDate(str(payment['createdAt']))
            : null,
      refundAmount: _numOrNull(refund?.['amount']) ?? 0.0,
      refundLegs: (asList(refund?.['legs']) ?? []).filter(isMap).map((l) => ({
        refundTo: str(l['refundTo'] ?? ''),
        amount: _numOrNull(l['amount']) ?? 0,
        status: str(l['status'] ?? ''),
      })),
      deliveryPartner: isMap(partner) ? DeliveryPartner.fromApi(partner) : null,
      riderLat: _numOrNull(currentLocation?.['lat']),
      riderLng: _numOrNull(currentLocation?.['lng']),
      // GeoJSON is [lng, lat] everywhere it is stored or returned.
      restaurantLat: OrderModel._coord(restaurantLocation?.['coordinates'], 1),
      restaurantLng: OrderModel._coord(restaurantLocation?.['coordinates'], 0),
      dropLat: OrderModel._coord(addressLocation?.['coordinates'], 1),
      dropLng: OrderModel._coord(addressLocation?.['coordinates'], 0),
      roadDistanceKm: _numOrNull(pricing['roadDistanceKm']),
      roadDurationMins: _intOrNull(pricing['roadDurationMins']),
      eta: OrderEta.fromApi(isMap(json['eta']) ? json['eta'] : null),
      delay: isMap(json['delay'])
        ? {
            reasonLabel: str(json['delay']['reasonLabel'] ?? 'Running late'),
            note: str(json['delay']['note'] ?? ''),
            extraMinutes: _intOrNull(json['delay']['extraMinutes']) ?? 0,
            newEta: json['delay']['newEta'] == null ? null : tryParseDate(json['delay']['newEta']),
          }
        : null,
      dropOtpRequired: asBool(dropOtp['required']) ?? false,
      dropOtpVerified: asBool(dropOtp['verified']) ?? false,
      statusHistory: (asList(json['statusHistory']) ?? []).filter(isMap).map((e) => OrderStatusEvent.fromApi(e)),
      // List payloads may omit it; the cancel entry's note carries the same reason.
      cancellationReason:
        str(json['cancellationReason'] ?? '').trim() ||
        str(
          [...(asList(json['statusHistory']) ?? [])]
            .filter(isMap)
            .reverse()
            .find((e) => str(e['to'] ?? '').toLowerCase().includes('cancel'))?.['note'] ?? '',
        ).trim(),
      cancelledBy: str(json['cancelledBy'] ?? ''),
      createdAt: created == null ? null : tryParseDate(created),
      deliveredAt: delivered == null ? null : tryParseDate(delivered),
      acceptanceDeadlineAt: acceptanceDeadline == null ? null : tryParseDate(acceptanceDeadline),
      // House/flat details first: without them the address on the order was incomplete.
      deliveryAddress: [address['additionalDetails'], address['street'], address['city'], address['state'], address['zipCode']]
        .filter((e): e is string => typeof e === 'string')
        .filter((e) => e.trim().length > 0)
        .join(', '),
      customerName: str(json['customerName'] ?? address['name'] ?? address['fullName'] ?? ''),
      customerPhone: str(json['customerPhone'] ?? address['phone'] ?? ''),
      landmark: str(address['landmark'] ?? ''),
      isForSomeoneElse: isForSomeone,
      recipientName: recName,
      recipientPhone: recPhone,
      foodRating: _numOrNull(restaurantRatingMap?.['rating']) ?? 0.0,
      deliveryRating: _numOrNull(deliveryRatingMap?.['rating']) ?? 0.0,
      foodRatingComment: str(restaurantRatingMap?.['comment'] ?? ''),
      deliveryRatingComment: str(deliveryRatingMap?.['comment'] ?? ''),
    });
  }
}
