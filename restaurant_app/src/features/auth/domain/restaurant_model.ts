/** Dart `double.tryParse(s)`. */
function tryParseDouble(s: string): number | null {
  const t = s.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isNaN(n) ? null : n;
}

/**
 * Reads latitude/longitude out of a `location`-shaped map. The backend's
 * `normalizeRestaurantLocation` always sets explicit `latitude`/`longitude`
 * keys, but this falls back to the GeoJSON `coordinates: [lng, lat]` pair
 * just in case a given endpoint ever omits them.
 */
function latLngFrom(
  loc: Record<string, any>,
  { isLat }: { isLat: boolean },
): number | null {
  const direct = isLat ? loc["latitude"] : loc["longitude"];
  if (direct != null) return tryParseDouble(String(direct));
  const coordinates = loc["coordinates"];
  if (Array.isArray(coordinates) && coordinates.length > 1) {
    const value = isLat ? coordinates[1] : coordinates[0];
    return tryParseDouble(String(value));
  }
  return null;
}

const isMap = (v: unknown): v is Record<string, any> =>
  v != null && typeof v === "object" && !Array.isArray(v);

/**
 * An edit an admin still has to approve (or turned down). An approved
 * restaurant's name, contact, KYC and bank edits are held server-side
 * (profileChange.service.js / bankChange.service.js) instead of applied.
 */
export class PendingChange {
  constructor(
    readonly status: string,
    readonly fields: string[],
    readonly rejectionReason: string,
  ) {}

  get isPending(): boolean {
    return this.status === "pending";
  }

  static fromJson(v: unknown, fallbackFields: string[] = []): PendingChange | null {
    if (!isMap(v)) return null;
    const fields = Array.isArray(v["fields"]) ? v["fields"].map((e: unknown) => String(e)) : fallbackFields;
    return new PendingChange(String(v["status"] ?? ""), fields, String(v["rejectionReason"] ?? ""));
  }
}

export interface RestaurantModelParams {
  id: string;
  restaurantId: string;
  /** Server's display code (REST + last 6 of the id) — what admin shows. */
  restaurantCode?: string;
  /** Held profile / bank edits on an approved restaurant (GET /current). */
  pendingProfileChange?: PendingChange | null;
  pendingBankChange?: PendingChange | null;
  restaurantName: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  primaryContactNumber: string;
  pureVegRestaurant: boolean;
  status: string;
  rejectionReason: string;
  isAcceptingOrders: boolean;
  /** Packing charge per order (₹); null when the server didn't send it. */
  packagingCharge: number | null;
  profileImage: string;

  addressLine1: string;
  addressLine2: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
  landmark: string;
  formattedAddress: string;

  cuisines: string[];
  openDays: string[];
  openingTime: string;
  closingTime: string;
  estimatedDeliveryTime: string;

  panNumber: string;
  nameOnPan: string;
  panImage: string;
  gstRegistered: boolean;
  gstNumber: string;
  gstLegalName: string;
  gstAddress: string;
  gstImage: string;
  fssaiNumber: string;
  fssaiExpiry: string;
  fssaiImage: string;

  accountHolderName: string;
  accountNumber: string;
  ifscCode: string;
  accountType: string;
  upiId: string;
  upiQrImage: string;

  latitude: number | null;
  longitude: number | null;
  pendingLatitude: number | null;
  pendingLongitude: number | null;
  locationUpdateStatus: string;
  locationRejectionReason: string;
  zoneId: string;

  rating: number;
  totalRatings: number;
}

/**
 * The restaurant partner document, as returned by `GET /food/restaurant/current`
 * and (in a lighter shape) inside the OTP verify response's `user` field.
 *
 * This is the single shared data source for the Explore-section screens
 * (outlet info, restaurant status, delivery settings, bank details, zone
 * setup) — every one of them reads a slice of this same model.
 */
export class RestaurantModel implements RestaurantModelParams {
  readonly id!: string;
  readonly restaurantId!: string;
  readonly restaurantCode?: string;
  readonly pendingProfileChange?: PendingChange | null;
  readonly pendingBankChange?: PendingChange | null;
  readonly restaurantName!: string;
  readonly ownerName!: string;
  readonly ownerEmail!: string;
  readonly ownerPhone!: string;
  readonly primaryContactNumber!: string;
  readonly pureVegRestaurant!: boolean;
  readonly status!: string;
  readonly rejectionReason!: string;
  readonly isAcceptingOrders!: boolean;
  readonly packagingCharge!: number | null;
  readonly profileImage!: string;

  readonly addressLine1!: string;
  readonly addressLine2!: string;
  readonly area!: string;
  readonly city!: string;
  readonly state!: string;
  readonly pincode!: string;
  readonly landmark!: string;
  readonly formattedAddress!: string;

  readonly cuisines!: string[];
  readonly openDays!: string[];
  readonly openingTime!: string;
  readonly closingTime!: string;
  readonly estimatedDeliveryTime!: string;

  readonly panNumber!: string;
  readonly nameOnPan!: string;
  readonly panImage!: string;
  readonly gstRegistered!: boolean;
  readonly gstNumber!: string;
  readonly gstLegalName!: string;
  readonly gstAddress!: string;
  readonly gstImage!: string;
  readonly fssaiNumber!: string;
  readonly fssaiExpiry!: string;
  readonly fssaiImage!: string;

  readonly accountHolderName!: string;
  readonly accountNumber!: string;
  readonly ifscCode!: string;
  readonly accountType!: string;
  readonly upiId!: string;
  readonly upiQrImage!: string;

  readonly latitude!: number | null;
  readonly longitude!: number | null;
  readonly pendingLatitude!: number | null;
  readonly pendingLongitude!: number | null;
  readonly locationUpdateStatus!: string;
  readonly locationRejectionReason!: string;
  readonly zoneId!: string;

  readonly rating!: number;
  readonly totalRatings!: number;

  constructor(p: RestaurantModelParams) {
    Object.assign(this, p);
  }

  static fromJson(json: Record<string, any>): RestaurantModel {
    const asDouble = (v: any): number | null =>
      v == null ? null : tryParseDouble(String(v));
    const asStringList = (v: any): string[] =>
      Array.isArray(v) ? v.map((e) => String(e)) : [];
    // The backend nests all address/geo fields under a single `location`
    // object (see `toRestaurantProfile`/`normalizeRestaurantLocation` in
    // restaurant.service.js) — it never flattens them to the top level.
    const fromLocation = (loc: Record<string, any>, key: string): string =>
      String(loc[key] ?? "");
    // Document images (profileImage/panImage/gstImage/fssaiImage/upiQrImage)
    // come back as `{ url }` objects, not plain strings — but stay lenient
    // in case a given endpoint ever returns a bare string instead.
    const extractImageUrl = (value: any): string => {
      if (value == null) return "";
      if (isMap(value)) return String(value["url"] ?? "");
      return String(value);
    };
    const str = (v: any, fallback = ""): string => String(v ?? fallback);

    const location: Record<string, any> = isMap(json["location"])
      ? { ...json["location"] }
      : {};
    const pendingLocation: Record<string, any> = isMap(json["pendingLocation"])
      ? { ...json["pendingLocation"] }
      : {};

    return new RestaurantModel({
      id: str(json["_id"] ?? json["id"]),
      restaurantId: str(json["restaurantId"]),
      restaurantCode: str(json["restaurantCode"]),
      pendingProfileChange: PendingChange.fromJson(json["pendingProfileChange"]),
      pendingBankChange: PendingChange.fromJson(json["pendingBankChange"], [
        "Bank & UPI details",
      ]),
      restaurantName: str(json["restaurantName"]),
      ownerName: str(json["ownerName"]),
      ownerEmail: str(json["ownerEmail"]),
      ownerPhone: str(json["ownerPhone"]),
      primaryContactNumber: str(json["primaryContactNumber"]),
      pureVegRestaurant: json["pureVegRestaurant"] === true,
      status: str(json["status"], "pending"),
      rejectionReason: str(json["rejectionReason"]),
      isAcceptingOrders: json["isAcceptingOrders"] === true,
      packagingCharge: asDouble(json["packagingCharge"]),
      profileImage: extractImageUrl(json["profileImage"]),
      addressLine1: fromLocation(location, "addressLine1"),
      addressLine2: fromLocation(location, "addressLine2"),
      area: fromLocation(location, "area"),
      city: fromLocation(location, "city"),
      state: fromLocation(location, "state"),
      pincode: fromLocation(location, "pincode"),
      landmark: fromLocation(location, "landmark"),
      formattedAddress:
        (location["formattedAddress"] != null
          ? String(location["formattedAddress"])
          : null) ??
        (location["address"] != null ? String(location["address"]) : null) ??
        "",
      cuisines: asStringList(json["cuisines"]),
      openDays: asStringList(json["openDays"]),
      openingTime: str(json["openingTime"], "09:00"),
      closingTime: str(json["closingTime"], "22:00"),
      estimatedDeliveryTime: str(json["estimatedDeliveryTime"], "30"),
      panNumber: str(json["panNumber"]),
      nameOnPan: str(json["nameOnPan"]),
      panImage: extractImageUrl(json["panImage"]),
      gstRegistered: json["gstRegistered"] === true,
      gstNumber: str(json["gstNumber"]),
      gstLegalName: str(json["gstLegalName"]),
      gstAddress: str(json["gstAddress"]),
      gstImage: extractImageUrl(json["gstImage"]),
      fssaiNumber: str(json["fssaiNumber"]),
      fssaiExpiry: str(json["fssaiExpiry"]),
      fssaiImage: extractImageUrl(json["fssaiImage"]),
      accountHolderName: str(json["accountHolderName"]),
      accountNumber: str(json["accountNumber"]),
      ifscCode: str(json["ifscCode"]),
      accountType: str(json["accountType"]),
      upiId: str(json["upiId"]),
      upiQrImage: extractImageUrl(json["upiQrImage"]),
      latitude: latLngFrom(location, { isLat: true }),
      longitude: latLngFrom(location, { isLat: false }),
      pendingLatitude: latLngFrom(pendingLocation, { isLat: true }),
      pendingLongitude: latLngFrom(pendingLocation, { isLat: false }),
      locationUpdateStatus: str(json["locationUpdateStatus"]),
      locationRejectionReason: str(json["locationRejectionReason"]),
      zoneId: str(json["zoneId"]),
      rating: asDouble(json["rating"]) ?? 0,
      totalRatings:
        typeof json["totalRatings"] === "number"
          ? Math.trunc(json["totalRatings"])
          : 0,
    });
  }

  /**
   * The id admin and payouts use: the server's `restaurantCode`, else the same
   * REST + last-6-of-id rule (utils/helpers.js restaurantDisplayId).
   */
  get displayCode(): string {
    if (this.restaurantCode != null && this.restaurantCode.length > 0) return this.restaurantCode;
    return this.id.length > 0 ? `REST${this.id.slice(-6).toUpperCase()}` : "";
  }

  get isApproved(): boolean {
    return this.status === "approved";
  }
  get isPending(): boolean {
    return this.status === "pending";
  }
  get isRejected(): boolean {
    return this.status === "rejected";
  }
  get hasPendingLocationUpdate(): boolean {
    return this.locationUpdateStatus === "pending";
  }

  get fullAddress(): string {
    const parts = [
      this.addressLine1,
      this.addressLine2,
      this.landmark,
      this.area,
      this.city,
      this.state,
      this.pincode,
    ].filter((p) => p.trim().length > 0);
    return parts.length === 0 ? this.formattedAddress : parts.join(", ");
  }
}
