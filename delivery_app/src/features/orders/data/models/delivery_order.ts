type Json = Record<string, any>;

function isMap(v: unknown): v is Json {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/** Dart `v as String?` for wire values: a string, else null. */
function asStr(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

/** Dart `(v as num?)?.toDouble()`. */
function asNum(v: unknown): number | null {
  return typeof v === 'number' ? v : null;
}

/** Dart `double.tryParse`. */
function tryParseDouble(s: string): number | null {
  const t = s.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isNaN(n) ? null : n;
}

/** Dart `int.tryParse`. */
function tryParseInt(s: string): number | null {
  const t = s.trim();
  return /^[+-]?\d+$/.test(t) ? parseInt(t, 10) : null;
}

/** Dart string interpolation of a possibly-null value (`'$v'`). */
function interp(v: unknown): string {
  return v == null ? 'null' : String(v);
}

function extractUserId(value: unknown): string | null {
  if (isMap(value)) {
    const id = value['_id'] ?? value['id'];
    return id == null ? null : String(id);
  }
  if (typeof value === 'string' && value.length > 0) return value;
  return null;
}

/** An add-on chosen for a product line, priced as at order time. */
export class OrderItemAddon {
  readonly name: string;
  readonly price: number;

  constructor(p: { name: string; price: number }) {
    this.name = p.name;
    this.price = p.price;
  }

  static fromJson(json: Json): OrderItemAddon {
    return new OrderItemAddon({
      name: asStr(json['name']) ?? '',
      price: asNum(json['price']) ?? 0,
    });
  }
}

/**
 * One product line on a Quick Commerce order.
 *
 * Mirrors the backend's `orderItemSchema`. The catalogue fields — brand,
 * packSize, image, compareAtPrice — are snapshotted at order time, so they
 * stay truthful even after the seller edits the product.
 */
export class OrderItem {
  readonly name: string;
  /** Unit price actually charged, add-ons already folded in. */
  readonly price: number;
  readonly quantity: number;
  readonly itemId: string | null;
  readonly image: string | null;
  /** e.g. "Amul" — shown under the product name when present. */
  readonly brand: string | null;
  /** Free text from the seller: "500 g", "pack of 6". */
  readonly packSize: string | null;
  readonly categoryName: string | null;
  readonly variantName: string | null;
  /** Compare-at / printed price snapshot (`otherPrice`). Shown struck through only when it genuinely exceeds price. */
  readonly compareAtPrice: number;
  /** Per-line GST percentage. `null` means the order-wide rate applied. */
  readonly gstRate: number | null;
  readonly addons: OrderItemAddon[];
  readonly isVeg: boolean;
  readonly notes: string | null;

  constructor(p: {
    name: string;
    price: number;
    quantity: number;
    itemId?: string | null;
    image?: string | null;
    brand?: string | null;
    packSize?: string | null;
    categoryName?: string | null;
    variantName?: string | null;
    compareAtPrice?: number;
    gstRate?: number | null;
    addons?: OrderItemAddon[];
    isVeg?: boolean;
    notes?: string | null;
  }) {
    this.name = p.name;
    this.price = p.price;
    this.quantity = p.quantity;
    this.itemId = p.itemId ?? null;
    this.image = p.image ?? null;
    this.brand = p.brand ?? null;
    this.packSize = p.packSize ?? null;
    this.categoryName = p.categoryName ?? null;
    this.variantName = p.variantName ?? null;
    this.compareAtPrice = p.compareAtPrice ?? 0;
    this.gstRate = p.gstRate ?? null;
    this.addons = p.addons ?? [];
    this.isVeg = p.isVeg ?? true;
    this.notes = p.notes ?? null;
  }

  /** What this line costs in total — the number that should be summed. */
  get lineTotal(): number {
    return this.price * this.quantity;
  }

  get hasDiscount(): boolean {
    return this.compareAtPrice > this.price && this.price > 0;
  }

  /** "500 g · Amul" — the secondary line under the product name. */
  get subtitle(): string {
    return [this.packSize, this.brand, this.variantName]
      .filter((e): e is string => e != null && e.length > 0)
      .join(' · ');
  }

  private static trimmedOrNull(value: unknown): string | null {
    const v = asStr(value)?.trim();
    return v == null || v.length === 0 ? null : v;
  }

  static fromJson(json: Json): OrderItem {
    const addons = Array.isArray(json['addons']) ? (json['addons'] as unknown[]) : [];
    return new OrderItem({
      name: asStr(json['name']) ?? '',
      price: asNum(json['price']) ?? 0,
      quantity: Math.trunc(asNum(json['quantity']) ?? 1),
      itemId: OrderItem.trimmedOrNull(json['itemId']),
      image: OrderItem.trimmedOrNull(json['image']),
      brand: OrderItem.trimmedOrNull(json['brand']),
      packSize: OrderItem.trimmedOrNull(json['packSize']),
      categoryName: OrderItem.trimmedOrNull(json['categoryName']),
      variantName: OrderItem.trimmedOrNull(json['variantName']),
      compareAtPrice: asNum(json['otherPrice']) ?? 0,
      gstRate: asNum(json['gstRate']),
      addons: addons.filter(isMap).map(OrderItemAddon.fromJson),
      isVeg: typeof json['isVeg'] === 'boolean' ? json['isVeg'] : true,
      notes: OrderItem.trimmedOrNull(json['notes']),
    });
  }
}

export class GeoPoint {
  readonly lat: number;
  readonly lng: number;

  constructor(p: { lat: number; lng: number }) {
    this.lat = p.lat;
    this.lng = p.lng;
  }

  static fromCoordinates(coordinates: unknown): GeoPoint | null {
    if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
    const lng = asNum(coordinates[0]);
    const lat = asNum(coordinates[1]);
    if (lat == null || lng == null) return null;
    return new GeoPoint({ lat, lng });
  }

  /**
   * A location from whichever shape the server sent: a GeoJSON `location`
   * (`coordinates: [lng, lat]`), or plain `latitude`/`longitude` or `lat`/`lng`.
   *
   * Only the GeoJSON shape used to be read, but the restaurant arrives with
   * plain latitude/longitude — so before pickup there was no destination.
   */
  static fromAny(json: Json): GeoPoint | null {
    const location = json['location'];
    if (isMap(location)) {
      const fromGeoJson = GeoPoint.fromCoordinates(location['coordinates']);
      if (fromGeoJson != null) return fromGeoJson;
    }
    const number = (v: unknown): number | null =>
      typeof v === 'number' ? v : tryParseDouble(`${v ?? ''}`);
    const lat = number(json['latitude'] ?? json['lat']);
    const lng = number(json['longitude'] ?? json['lng']);
    // 0,0 is the "never set" value some records carry, not a real place.
    if (lat == null || lng == null || (lat === 0 && lng === 0)) return null;
    return new GeoPoint({ lat, lng });
  }
}

export class StoreInfo {
  readonly name: string;
  readonly phone: string | null;
  readonly addressLine1: string | null;
  readonly area: string | null;
  readonly city: string | null;
  readonly profileImage: string | null;
  /** Single hero image for the store page. */
  readonly coverImage: string | null;
  readonly coverImages: string[];
  /**
   * Photos of the PREMISES, uploaded specifically so the rider can recognise
   * the storefront at pickup ("Premises Gallery — shown to the delivery
   * partner at pickup").
   */
  readonly galleryImages: string[];
  /** Seller-uploaded catalogue/shelf photos (wire key `menuImages`). */
  readonly catalogImages: string[];
  readonly location: GeoPoint | null;
  /** Free-text landmark the seller gave, e.g. "Near SBI ATM". */
  readonly landmark: string | null;

  constructor(p: {
    name: string;
    phone?: string | null;
    addressLine1?: string | null;
    area?: string | null;
    city?: string | null;
    profileImage?: string | null;
    coverImage?: string | null;
    coverImages?: string[];
    galleryImages?: string[];
    catalogImages?: string[];
    location?: GeoPoint | null;
    landmark?: string | null;
  }) {
    this.name = p.name;
    this.phone = p.phone ?? null;
    this.addressLine1 = p.addressLine1 ?? null;
    this.area = p.area ?? null;
    this.city = p.city ?? null;
    this.profileImage = p.profileImage ?? null;
    this.coverImage = p.coverImage ?? null;
    this.coverImages = p.coverImages ?? [];
    this.galleryImages = p.galleryImages ?? [];
    this.catalogImages = p.catalogImages ?? [];
    this.location = p.location ?? null;
    this.landmark = p.landmark ?? null;
  }

  get address(): string {
    return [this.addressLine1, this.area, this.city]
      .filter((e): e is string => e != null && e.length > 0)
      .join(', ');
  }

  /**
   * All store-uploaded photos (premises + catalogue media first, profile logo
   * last as a fallback), deduped and with empty/null entries removed.
   */
  get allImages(): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    const candidates: (string | null)[] = [
      // Premises photos first: they are the ones taken for this exact purpose.
      ...this.galleryImages,
      this.coverImage,
      ...this.coverImages,
      ...this.catalogImages,
      this.profileImage,
    ];
    for (const url of candidates) {
      if (url == null) continue;
      if (url.length > 0 && !seen.has(url)) {
        seen.add(url);
        result.push(url);
      }
    }
    return result;
  }

  /**
   * The photo shown on the map marker and pickup card — prefers the store's
   * uploaded "Media" photos over the plain profile logo.
   */
  get displayImage(): string | null {
    // Same order as allImages: a premises photo beats a marketing cover, which
    // beats a catalogue shot, which beats the logo.
    if (this.galleryImages.length > 0) return this.galleryImages[0];
    if (this.coverImage != null && this.coverImage.length > 0) return this.coverImage;
    if (this.coverImages.length > 0) return this.coverImages[0];
    if (this.catalogImages.length > 0) return this.catalogImages[0];
    return this.profileImage;
  }

  private static stringList(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((e): e is string => typeof e === 'string' && e.length > 0);
  }

  static fromJson(json: Json): StoreInfo {
    return new StoreInfo({
      name: asStr(json['restaurantName']) ?? asStr(json['name']) ?? '',
      phone: asStr(json['phone']) ?? asStr(json['ownerPhone']),
      addressLine1: asStr(json['addressLine1']) ?? asStr(json['address']),
      area: asStr(json['area']),
      city: asStr(json['city']),
      profileImage: asStr(json['profileImage']),
      coverImage: asStr(json['coverImage']),
      coverImages: StoreInfo.stringList(json['coverImages']),
      galleryImages: StoreInfo.stringList(json['galleryImages']),
      catalogImages: StoreInfo.stringList(json['menuImages']),
      location: GeoPoint.fromAny(json),
      landmark: asStr(json['landmark'])?.trim() ?? null,
    });
  }
}

/** The delivery address's name ("name" / "fullName"), else fallback. */
function receiverName(address: Json | null | undefined, fallback: unknown): string {
  for (const key of ['name', 'fullName', 'recipientName']) {
    const v = `${address?.[key] ?? ''}`.trim();
    if (v.length > 0) return v;
  }
  return `${fallback ?? ''}`.trim();
}

export class DeliveryAddress {
  readonly street: string;
  readonly additionalDetails: string | null;
  readonly city: string | null;
  readonly state: string | null;
  readonly phone: string | null;
  readonly location: GeoPoint | null;
  /** "Home" | "Office" | "Other" — shown as a chip on the drop card. */
  readonly label: string | null;

  constructor(p: {
    street: string;
    additionalDetails?: string | null;
    city?: string | null;
    state?: string | null;
    phone?: string | null;
    location?: GeoPoint | null;
    label?: string | null;
  }) {
    this.street = p.street;
    this.additionalDetails = p.additionalDetails ?? null;
    this.city = p.city ?? null;
    this.state = p.state ?? null;
    this.phone = p.phone ?? null;
    this.location = p.location ?? null;
    this.label = p.label ?? null;
  }

  get fullAddress(): string {
    return [this.street, this.additionalDetails, this.city]
      .filter((e): e is string => e != null && e.length > 0)
      .join(', ');
  }

  static fromJson(json: Json): DeliveryAddress {
    return new DeliveryAddress({
      street: asStr(json['street']) ?? asStr(json['address']) ?? '',
      additionalDetails: asStr(json['additionalDetails']),
      city: asStr(json['city']),
      state: asStr(json['state']),
      phone: asStr(json['phone']),
      location: GeoPoint.fromAny(json),
      label: asStr(json['label'])?.trim() ?? null,
    });
  }
}

export interface DeliveryOrderParams {
  id: string;
  orderCode: string;
  orderStatus: string;
  currentPhase: string;
  store: StoreInfo;
  deliveryAddress: DeliveryAddress;
  items: OrderItem[];
  customerName: string;
  customerPhone: string;
  customerId?: string | null;
  customerPhoto?: string | null;
  paymentMethod: string;
  paymentStatus: string;
  total: number;
  /** What the rider collects at the door; falls back to `total` when the server omits it. */
  cashToCollect?: number | null;
  riderEarning: number;
  isQuickDelivery?: boolean;
  customerRating?: number | null;
  customerRatingComment?: string;
  dropOtpRequired: boolean;
  dropOtpVerified: boolean;
  deliveryInstructions?: string | null;
  storeNote?: string | null;
  pickupDistanceKm?: number | null;
  tripDistanceKm?: number | null;
  tripDurationMins?: number | null;
  etaMinutes?: number | null;
  estimatedDeliveryAt?: Date | null;
  promisedDeliveryAt?: Date | null;
  acceptanceDeadlineAt?: Date | null;
  offerId?: string | null;
  acceptTimeoutSeconds?: number | null;
  placedAt?: Date | null;
  pickedUpAt?: Date | null;
  deliveredAt?: Date | null;
}

export interface Eta {
  mins: number;
  /** Part of it is a straight-line guess, not a routed or server figure. */
  approx: boolean;
  at: Date;
}

/**
 * Drive minutes for a straight-line distance — the backend's own fallback
 * (eta.service.js): 22 km/h city speed, roads 1.3× the crow-flies distance.
 */
export function approxDriveMins(km: number): number {
  return Math.max(1, Math.ceil(((km * 1.3) / 22) * 60));
}

/** "18 min", "~1 h 5 min". */
export function formatEtaMins(mins: number, approx = false): string {
  const m = Math.max(1, Math.round(mins));
  const text = m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 > 0 ? ` ${m % 60} min` : ''}`;
  return approx ? `~${text}` : text;
}

/** "7:45 PM". */
export function formatClock(d: Date): string {
  const hr = d.getHours();
  const hour = hr % 12 === 0 ? 12 : hr % 12;
  return `${hour}:${String(d.getMinutes()).padStart(2, '0')} ${hr >= 12 ? 'PM' : 'AM'}`;
}

/** "ETA 18 min · by 7:45 PM" — one wording for every ETA chip. */
export function formatEta(eta: Eta): string {
  return `ETA ${formatEtaMins(eta.mins, eta.approx)} · by ${formatClock(eta.at)}`;
}

export class DeliveryOrder {
  readonly id: string;
  readonly orderCode: string;
  readonly orderStatus: string;
  readonly currentPhase: string;
  readonly store: StoreInfo;
  readonly deliveryAddress: DeliveryAddress;
  readonly items: OrderItem[];
  readonly customerName: string;
  readonly customerPhone: string;
  readonly customerId: string | null;
  readonly customerPhoto: string | null;
  readonly paymentMethod: string;
  readonly paymentStatus: string;
  readonly total: number;
  /**
   * What the rider collects at the door: the cash part of the order after any
   * wallet payment, 0 once paid or for prepaid orders. Show this, not `total`.
   */
  readonly cashToCollect: number;
  readonly riderEarning: number;
  /** The customer paid extra for quick delivery: pick up and drop first. */
  readonly isQuickDelivery: boolean;
  /**
   * What the customer scored this delivery, once they have rated it. Null
   * means not yet rated — which is not the same as a low score.
   */
  readonly customerRating: number | null;
  readonly customerRatingComment: string;
  readonly dropOtpRequired: boolean;
  readonly dropOtpVerified: boolean;
  readonly deliveryInstructions: string | null;
  readonly storeNote: string | null;
  readonly pickupDistanceKm: number | null;
  readonly tripDistanceKm: number | null;
  readonly tripDurationMins: number | null;
  /**
   * The server's live delivery ETA (eta.service.js): minutes to the
   * customer and the clock time, refreshed on status changes and rider pings.
   * Only set once the order is live; an offer carries neither.
   */
  readonly etaMinutes: number | null;
  readonly estimatedDeliveryAt: Date | null;
  /** The first ETA the customer was shown — what a finished trip is measured against. */
  readonly promisedDeliveryAt: Date | null;
  readonly acceptanceDeadlineAt: Date | null;
  /**
   * The dispatch offer this alert belongs to. The server may come back to this
   * rider in a later round with a NEW offer for the same order; the id is what
   * tells that apart from a duplicate of an offer already answered.
   */
  readonly offerId: string | null;
  /**
   * How long the rider has to accept, as the admin set it. Used when the
   * absolute deadline is missing or already past (a push held in Doze).
   */
  readonly acceptTimeoutSeconds: number | null;
  /** When the customer placed the order — the order's `createdAt` ("Order Time"). */
  readonly placedAt: Date | null;
  readonly pickedUpAt: Date | null;
  readonly deliveredAt: Date | null;

  constructor(p: DeliveryOrderParams) {
    this.id = p.id;
    this.orderCode = p.orderCode;
    this.orderStatus = p.orderStatus;
    this.currentPhase = p.currentPhase;
    this.store = p.store;
    this.deliveryAddress = p.deliveryAddress;
    this.items = p.items;
    this.customerName = p.customerName;
    this.customerPhone = p.customerPhone;
    this.customerId = p.customerId ?? null;
    this.customerPhoto = p.customerPhoto ?? null;
    this.paymentMethod = p.paymentMethod;
    this.paymentStatus = p.paymentStatus;
    this.total = p.total;
    this.cashToCollect = p.cashToCollect ?? p.total;
    this.riderEarning = p.riderEarning;
    this.isQuickDelivery = p.isQuickDelivery ?? false;
    this.customerRating = p.customerRating ?? null;
    this.customerRatingComment = p.customerRatingComment ?? '';
    this.dropOtpRequired = p.dropOtpRequired;
    this.dropOtpVerified = p.dropOtpVerified;
    this.deliveryInstructions = p.deliveryInstructions ?? null;
    this.storeNote = p.storeNote ?? null;
    this.pickupDistanceKm = p.pickupDistanceKm ?? null;
    this.tripDistanceKm = p.tripDistanceKm ?? null;
    this.tripDurationMins = p.tripDurationMins ?? null;
    this.etaMinutes = p.etaMinutes ?? null;
    this.estimatedDeliveryAt = p.estimatedDeliveryAt ?? null;
    this.promisedDeliveryAt = p.promisedDeliveryAt ?? null;
    this.acceptanceDeadlineAt = p.acceptanceDeadlineAt ?? null;
    this.offerId = p.offerId ?? null;
    this.acceptTimeoutSeconds = p.acceptTimeoutSeconds ?? null;
    this.placedAt = p.placedAt ?? null;
    this.pickedUpAt = p.pickedUpAt ?? null;
    this.deliveredAt = p.deliveredAt ?? null;
  }

  /** Door-to-door time for a finished delivery, in ms. Null until it is finished. */
  get deliveryDuration(): number | null {
    return this.placedAt != null && this.deliveredAt != null
      ? this.deliveredAt.getTime() - this.placedAt.getTime()
      : null;
  }

  /**
   * Minutes until the customer gets the food, or null when nothing on the
   * order says. A finished order has no ETA.
   *
   * Live orders: the server's own figure (`estimatedDeliveryAt`, else
   * `etaMinutes`). Offers: the restaurant→customer drive the server routed
   * (`tripDurationMins`) plus the rider's leg to the restaurant, which is only
   * a straight-line estimate — so the result is flagged approximate.
   */
  get eta(): Eta | null {
    if (
      this.deliveredAt != null ||
      DeliveryOrder.finishedStatuses.includes(this.orderStatus) ||
      this.orderStatus.includes('cancel')
    ) {
      return null;
    }
    if (this.estimatedDeliveryAt != null) {
      const mins = Math.ceil((this.estimatedDeliveryAt.getTime() - Date.now()) / 60000);
      if (mins > 0) return { mins, approx: false, at: this.estimatedDeliveryAt };
    }
    if (this.etaMinutes != null && this.etaMinutes > 0) {
      return { mins: this.etaMinutes, approx: false, at: new Date(Date.now() + this.etaMinutes * 60000) };
    }
    const pickupKm = this.pickupDistanceKm ?? 0;
    const pickupMins = pickupKm > 0 ? approxDriveMins(pickupKm) : 0;
    const tripMins = this.tripDurationMins ?? 0;
    const tripKm = this.tripDistanceKm ?? 0;
    const total =
      tripMins > 0 ? pickupMins + tripMins : tripKm > 0 ? pickupMins + approxDriveMins(tripKm) : 0;
    if (total <= 0) return null;
    return { mins: Math.round(total), approx: pickupMins > 0 || tripMins <= 0, at: new Date(Date.now() + total * 60000) };
  }

  static readonly finishedStatuses: readonly string[] = ['delivered', 'completed', 'cancelled', 'rejected'];

  get isCashOnDelivery(): boolean {
    return this.paymentMethod === 'cash';
  }

  get isPaid(): boolean {
    return this.paymentStatus === 'paid';
  }

  /** Distinct products on the order. */
  get productCount(): number {
    return this.items.length;
  }

  /**
   * Total units to hand over. This is the number that must match what comes
   * off the shelf — three of one product is three things to carry, not one.
   */
  get totalUnits(): number {
    return this.items.reduce((sum, item) => sum + item.quantity, 0);
  }

  /** "3 products · 7 items", collapsing to a single clause when they agree. */
  get itemsSummary(): string {
    const products = `${this.productCount} ${this.productCount === 1 ? 'product' : 'products'}`;
    if (this.totalUnits === this.productCount) return products;
    return `${products} · ${this.totalUnits} items`;
  }

  /** Phase-ordered progress, 0-based, for the trip stepper. */
  static readonly phaseOrder: readonly string[] = [
    'en_route_to_pickup',
    'at_pickup',
    'en_route_to_delivery',
    'at_drop',
    'delivered',
    'completed',
  ];

  get phaseIndex(): number {
    const i = DeliveryOrder.phaseOrder.indexOf(this.currentPhase);
    return i < 0 ? 0 : i;
  }

  /** True while the rider is still heading to / standing at the store. */
  get isPickupPhase(): boolean {
    return this.currentPhase === 'en_route_to_pickup' || this.currentPhase === 'at_pickup';
  }

  /**
   * Order statuses in which the server accepts a reassignment request:
   * accepted by this rider but not yet picked up.
   */
  static readonly reassignableStatuses: readonly string[] = [
    'confirmed',
    'preparing',
    'ready_for_pickup',
    'reached_pickup',
  ];

  /** True while the rider may still ask the admin to give this order to someone else. */
  get canRequestReassignment(): boolean {
    return this.isPickupPhase && DeliveryOrder.reassignableStatuses.includes(this.orderStatus);
  }

  /**
   * The `target` query value ApiEndpoints.orderRoute expects for the current
   * phase. The wire value is still `restaurant` — the backend field names are
   * unchanged by the quick-commerce move.
   */
  get routeTarget(): string {
    return this.isPickupPhase ? 'restaurant' : 'customer';
  }

  /** Where the rider is headed right now. */
  get activeDestination(): GeoPoint | null {
    return this.isPickupPhase ? this.store.location : this.deliveryAddress.location;
  }

  private params(): DeliveryOrderParams {
    return {
      id: this.id,
      orderCode: this.orderCode,
      orderStatus: this.orderStatus,
      currentPhase: this.currentPhase,
      store: this.store,
      deliveryAddress: this.deliveryAddress,
      items: this.items,
      customerName: this.customerName,
      customerPhone: this.customerPhone,
      customerId: this.customerId,
      customerPhoto: this.customerPhoto,
      paymentMethod: this.paymentMethod,
      paymentStatus: this.paymentStatus,
      total: this.total,
      cashToCollect: this.cashToCollect,
      riderEarning: this.riderEarning,
      isQuickDelivery: this.isQuickDelivery,
      customerRating: this.customerRating,
      customerRatingComment: this.customerRatingComment,
      dropOtpRequired: this.dropOtpRequired,
      dropOtpVerified: this.dropOtpVerified,
      deliveryInstructions: this.deliveryInstructions,
      storeNote: this.storeNote,
      pickupDistanceKm: this.pickupDistanceKm,
      tripDistanceKm: this.tripDistanceKm,
      tripDurationMins: this.tripDurationMins,
      etaMinutes: this.etaMinutes,
      estimatedDeliveryAt: this.estimatedDeliveryAt,
      promisedDeliveryAt: this.promisedDeliveryAt,
      acceptanceDeadlineAt: this.acceptanceDeadlineAt,
      offerId: this.offerId,
      acceptTimeoutSeconds: this.acceptTimeoutSeconds,
      placedAt: this.placedAt,
      pickedUpAt: this.pickedUpAt,
      deliveredAt: this.deliveredAt,
    };
  }

  copyWith(p: { dropOtpRequired?: boolean; dropOtpVerified?: boolean } = {}): DeliveryOrder {
    return new DeliveryOrder({
      ...this.params(),
      // The Dart copyWith does not carry the customer rating across.
      customerRating: null,
      customerRatingComment: '',
      dropOtpRequired: p.dropOtpRequired ?? this.dropOtpRequired,
      dropOtpVerified: p.dropOtpVerified ?? this.dropOtpVerified,
    });
  }

  /** This order with [store] in place of its own (see OrdersController.mutateCurrent). */
  withStore(store: StoreInfo): DeliveryOrder {
    return new DeliveryOrder({ ...this.params(), store });
  }

  /**
   * This order with offer's offer fields, for when the backend's fuller copy
   * of the order replaces the one an offer arrived with. The REST order has no
   * offer id, and its acceptanceDeadlineAt is the restaurant's, not the rider
   * offer's.
   */
  withOfferFrom(offer: DeliveryOrder): DeliveryOrder {
    return new DeliveryOrder({
      ...this.params(),
      pickupDistanceKm: offer.pickupDistanceKm ?? this.pickupDistanceKm,
      acceptanceDeadlineAt: offer.acceptanceDeadlineAt,
      offerId: offer.offerId,
      acceptTimeoutSeconds: offer.acceptTimeoutSeconds,
    });
  }

  /**
   * The delivery sanitizer flattens some seller fields onto the order root
   * (`restaurantLandmark`, `restaurantCoverImage`, `restaurantGalleryImages`)
   * instead of nesting them under the populated seller. This folds them back
   * in — but only where the nested document didn't already carry a value.
   */
  private static mergeFlattenedStoreFields(store: Json, order: Json): Json {
    const blank = (v: unknown) =>
      v == null || (typeof v === 'string' && v.trim().length === 0) || (Array.isArray(v) && v.length === 0);

    const merged: Json = { ...store };
    for (const [nested, flat] of [
      ['landmark', 'restaurantLandmark'],
      ['coverImage', 'restaurantCoverImage'],
      ['galleryImages', 'restaurantGalleryImages'],
    ] as const) {
      if (blank(merged[nested]) && !blank(order[flat])) {
        merged[nested] = order[flat];
      }
    }
    return merged;
  }

  static fromJson(json: Json): DeliveryOrder {
    const pricing: Json = isMap(json['pricing']) ? json['pricing'] : {};
    const payment: Json = isMap(json['payment']) ? json['payment'] : {};
    const deliveryState: Json = isMap(json['deliveryState']) ? json['deliveryState'] : {};
    const deliveryVerification: Json = isMap(json['deliveryVerification']) ? json['deliveryVerification'] : {};
    const dropOtp: Json = isMap(deliveryVerification['dropOtp']) ? deliveryVerification['dropOtp'] : {};
    const storeJson = json['restaurantId'];
    const addressJson: Json | null = isMap(json['deliveryAddress']) ? json['deliveryAddress'] : null;

    const n = (v: unknown): number => (typeof v === 'number' ? v : tryParseDouble(interp(v)) ?? 0.0);

    const ratings = isMap(json['ratings']) ? json['ratings'] : null;
    const partnerRating = ratings != null && isMap(ratings['deliveryPartner']) ? ratings['deliveryPartner'] : null;
    const userId = json['userId'];
    const items = Array.isArray(json['items']) ? (json['items'] as unknown[]) : [];

    return new DeliveryOrder({
      id: String(json['_id'] ?? ''),
      orderCode: asStr(json['order_id']) ?? asStr(json['orderId']) ?? '',
      orderStatus: asStr(json['orderStatus']) ?? '',
      currentPhase: asStr(deliveryState['currentPhase']) ?? 'en_route_to_pickup',
      // `restaurantLandmark` / `restaurantCoverImage` / `restaurantGalleryImages`
      // are flattened onto the order by the delivery sanitizer, so they are
      // merged back in here.
      store: isMap(storeJson)
        ? StoreInfo.fromJson(DeliveryOrder.mergeFlattenedStoreFields(storeJson, json))
        : new StoreInfo({ name: '' }),
      deliveryAddress: addressJson != null ? DeliveryAddress.fromJson(addressJson) : new DeliveryAddress({ street: '' }),
      items: items.filter(isMap).map(OrderItem.fromJson),
      // The person the food goes to: the delivery address's name. For an order
      // placed for someone else that is the receiver.
      customerName: receiverName(addressJson, json['customerName']),
      customerPhone: asStr(json['customerPhone']) ?? '',
      customerId: extractUserId(userId),
      customerPhoto:
        asStr(json['customerPhoto']) ??
        asStr(json['customerImage']) ??
        (isMap(userId) ? asStr(userId['profilePhoto']) ?? asStr(userId['image']) : null),
      paymentMethod: asStr(json['paymentMethod']) ?? asStr(payment['method']) ?? 'cash',
      paymentStatus: asStr(payment['status']) ?? 'cod_pending',
      total: asNum(pricing['total']) ?? 0,
      cashToCollect: asNum(json['cashToCollect']) ?? asNum(payment['amountDue']),
      riderEarning: n(json['riderEarning'] ?? json['earnings'] ?? json['earningAmount'] ?? json['deliveryEarning']),
      isQuickDelivery: pricing['deliveryMode'] === 'quick' || json['deliveryMode'] === 'quick',
      customerRating: partnerRating != null && typeof partnerRating['rating'] === 'number' ? partnerRating['rating'] : null,
      customerRatingComment: String(partnerRating?.['comment'] ?? ''),
      dropOtpRequired: typeof dropOtp['required'] === 'boolean' ? dropOtp['required'] : false,
      dropOtpVerified: typeof dropOtp['verified'] === 'boolean' ? dropOtp['verified'] : false,
      deliveryInstructions: asStr(json['note']) ?? asStr(json['deliveryInstructions']),
      storeNote: asStr(json['cookingNote']),
      pickupDistanceKm: n(json['pickupDistanceKm']),
      tripDistanceKm: n(json['tripDistanceKm'] ?? json['distanceKm']),
      tripDurationMins: n(json['tripDurationMins'] ?? json['roadDurationMins'] ?? pricing['roadDurationMins']),
      etaMinutes: DeliveryOrder.int(json['etaMinutes']),
      estimatedDeliveryAt: DeliveryOrder.date(json['estimatedDeliveryAt']),
      promisedDeliveryAt: DeliveryOrder.date(json['promisedDeliveryAt']),
      acceptanceDeadlineAt: DeliveryOrder.date(json['acceptanceDeadlineAt']),
      offerId: DeliveryOrder.str(json['offerId']),
      acceptTimeoutSeconds: DeliveryOrder.int(json['acceptTimeoutSeconds']),
      placedAt: DeliveryOrder.date(json['createdAt']),
      pickedUpAt: DeliveryOrder.date(deliveryState['pickedUpAt'] ?? json['pickedUpAt']),
      deliveredAt: DeliveryOrder.date(deliveryState['deliveredAt'] ?? json['deliveredAt']),
    });
  }

  /** Empty strings count as missing. */
  private static str(v: unknown): string | null {
    const s = v == null ? '' : String(v).trim();
    return s.length === 0 ? null : s;
  }

  /** FCM sends numbers as strings. */
  private static int(v: unknown): number | null {
    if (typeof v === 'number') return Math.trunc(v);
    return tryParseInt(v == null ? '' : String(v));
  }

  /**
   * The wire carries timestamps as ISO strings over REST and as whatever the
   * FCM payload stringified them to over push, so everything goes through
   * toString before parsing.
   */
  private static date(v: unknown): Date | null {
    if (v == null) return null;
    const d = new Date(String(v));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  /**
   * Parses the flat field set carried by the socket `new_order`/
   * `new_order_available` events and the FCM `data` payload — as opposed to
   * fromJson's nested REST-response shape.
   */
  static fromRealtimePayload(data: Json): DeliveryOrder {
    const n = (v: unknown): number => (typeof v === 'number' ? v : tryParseDouble(interp(v)) ?? 0.0);
    const nNullable = (v: unknown): number | null =>
      v == null ? null : typeof v === 'number' ? v : tryParseDouble(interp(v));

    const parseItems = (itemsData: unknown): OrderItem[] => {
      if (itemsData != null) {
        try {
          const list: unknown = typeof itemsData === 'string' ? JSON.parse(itemsData) : itemsData;
          if (Array.isArray(list)) {
            const parsed = list.filter(isMap).map(OrderItem.fromJson);
            if (parsed.length > 0) return parsed;
          }
        } catch {
          // fall through to the item count
        }
      }
      const count =
        tryParseInt(
          (data['itemCount'] != null ? String(data['itemCount']) : null) ??
            (data['totalItems'] != null ? String(data['totalItems']) : null) ??
            '0',
        ) ?? 0;
      return Array.from({ length: count }, () => new OrderItem({ name: 'Item', price: 0, quantity: 1 }));
    };

    const pricing = data['pricing'];
    return new DeliveryOrder({
      id: String(data['orderMongoId'] ?? data['_id'] ?? ''),
      // `orderId` is the MONGO id on this wire, not the human code — the
      // readable "AZ10567" is in `orderDisplayId` / `orderNumber`.
      orderCode:
        [data['orderDisplayId'], data['orderNumber']]
          .map((v) => (v == null ? '' : String(v).trim()))
          .find((v) => v.length > 0) ?? '',
      orderStatus: asStr(data['orderStatus']) ?? '',
      currentPhase: asStr(data['currentPhase']) ?? 'en_route_to_pickup',
      // The socket event and the FCM push name these differently
      // (`restaurantAddress`/`customerAddress` vs `pickupAddress`/`dropAddress`).
      store: new StoreInfo({
        name: asStr(data['restaurantName']) ?? '',
        addressLine1: asStr(data['restaurantAddress'] ?? data['pickupAddress']),
        // The push names it restaurantImage, the socket restaurantCoverImage.
        coverImage: asStr(data['restaurantImage'] ?? data['restaurantCoverImage']),
      }),
      deliveryAddress: new DeliveryAddress({
        street: asStr(data['customerAddress'] ?? data['dropAddress']) ?? '',
      }),
      items: parseItems(data['items']),
      customerName: receiverName({ name: data['recipientName'] }, data['customerName']),
      customerPhone: asStr(data['customerPhone']) ?? '',
      customerId: extractUserId(data['userId'] ?? data['customerId']),
      customerPhoto: asStr(data['customerPhoto']) ?? asStr(data['customerImage']),
      paymentMethod: asStr(data['paymentMethod']) ?? 'cash',
      paymentStatus: asStr(data['paymentStatus']) ?? 'cod_pending',
      total: n(data['total']),
      cashToCollect: nNullable(data['cashToCollect']),
      // `price` is the push's name for the partner's earning — it is what the
      // notification body prints as "Earnings: ₹…".
      riderEarning: n(data['riderEarning'] ?? data['earnings'] ?? data['price']),
      isQuickDelivery: data['deliveryMode'] === 'quick' || (isMap(pricing) && pricing['deliveryMode'] === 'quick'),
      dropOtpRequired: false,
      dropOtpVerified: false,
      pickupDistanceKm: nNullable(data['pickupDistanceKm']),
      tripDistanceKm: nNullable(data['tripDistanceKm'] ?? data['distance']),
      tripDurationMins: nNullable(data['tripDurationMins']),
      etaMinutes: DeliveryOrder.int(data['etaMinutes']),
      estimatedDeliveryAt: DeliveryOrder.date(data['estimatedDeliveryAt']),
      acceptanceDeadlineAt: DeliveryOrder.date(data['offerExpiresAt'] ?? data['acceptanceDeadlineAt']),
      offerId: DeliveryOrder.str(data['offerId']),
      acceptTimeoutSeconds: DeliveryOrder.int(data['acceptTimeoutSeconds']),
      placedAt: DeliveryOrder.date(data['createdAt'] ?? data['orderCreatedAt']),
    });
  }
}
