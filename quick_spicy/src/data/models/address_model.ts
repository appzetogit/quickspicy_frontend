import { asBool, str, tryParseDouble, type Json } from './json_utils';

/**
 * Parses a number that the API may send as a string.
 *
 * Prisma serializes `Decimal` columns as strings, so a bare `as num?` cast
 * throws (or silently nulls) on values like "4.5" and takes the whole parse
 * down with it.
 */
function _numOrNull(v: unknown): number | null {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return tryParseDouble(v.trim());
  return null;
}

export interface AddressModelParams {
  id: string;
  title: string;
  fullAddress: string;
  type: string;
  isDefault?: boolean;
  contactName?: string | null;
  contactPhone?: string | null;
  street?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  latitude?: number | null;
  longitude?: number | null;
}

export class AddressModel {
  readonly id: string;
  readonly title: string;
  readonly fullAddress: string;
  readonly type: string; // 'Home', 'Office', 'Other'
  readonly isDefault: boolean;
  readonly contactName: string | null;
  readonly contactPhone: string | null;

  // Backend fields — the order payload needs the raw parts and GeoJSON, while
  // the saved-address DTO takes flat latitude/longitude. The server converts.
  readonly street: string;
  readonly city: string;
  readonly state: string;
  readonly zipCode: string;
  readonly latitude: number | null;
  readonly longitude: number | null;

  constructor(p: AddressModelParams) {
    this.id = p.id;
    this.title = p.title;
    this.fullAddress = p.fullAddress;
    this.type = p.type;
    this.isDefault = p.isDefault ?? false;
    this.contactName = p.contactName ?? null;
    this.contactPhone = p.contactPhone ?? null;
    this.street = p.street ?? '';
    this.city = p.city ?? '';
    this.state = p.state ?? '';
    this.zipCode = p.zipCode ?? '';
    this.latitude = p.latitude ?? null;
    this.longitude = p.longitude ?? null;
  }

  /**
   * Maps `GET/POST /food/user/addresses`. The response carries every
   * coordinate representation at once (latitude/longitude, lat/lng, location).
   */
  static fromApi(json: Json): AddressModel {
    const parts = [json['street'], json['additionalDetails'], json['city'], json['state'], json['zipCode']]
      .filter((e): e is string => typeof e === 'string')
      .filter((e) => e.trim().length > 0);

    const customLabel = `${json['customLabel'] ?? ''}`.trim();
    return new AddressModel({
      id: str(json['_id'] ?? json['id'] ?? ''),
      // The name typed in "Save as" ("Mom's place"); the label is only the
      // Home/Office/Other type, which is all the server could store before.
      title: customLabel.length > 0 ? customLabel : str(json['label'] ?? 'Home'),
      fullAddress: parts.join(', '),
      type: str(json['label'] ?? 'Home'),
      isDefault: asBool(json['isDefault']) ?? false,
      contactName: `${json['contactName'] ?? ''}`.trim() || null,
      contactPhone: json['phone'] != null ? str(json['phone']) : null,
      street: str(json['street'] ?? ''),
      city: str(json['city'] ?? ''),
      state: str(json['state'] ?? ''),
      zipCode: str(json['zipCode'] ?? ''),
      latitude: _numOrNull(json['latitude']),
      longitude: _numOrNull(json['longitude']),
    });
  }

  /**
   * Who the rider should call here when that is not the account holder: the
   * name and number saved with the address. Null when it is the customer's own.
   */
  receiver(account: { name?: string | null; phone?: string | null }): { name: string; phone: string } | null {
    const digits = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '').slice(-10);
    const phone = digits(this.contactPhone);
    // The server takes only a 10-digit mobile as a receiver's number.
    if (!/^[6-9]\d{9}$/.test(phone)) return null;
    const name = (this.contactName ?? '').trim();
    const sameName = name.length === 0 || name.toLowerCase() === (account.name ?? '').trim().toLowerCase();
    if (phone === digits(account.phone) && sameName) return null;
    return { name: name.length > 0 ? name : this.title, phone };
  }

  /** Body for POST/PATCH /food/user/addresses (flat coordinates). */
  toApiPayload(): Json {
    const out: Json = { label: this.type };
    // Sent only when it says more than the type itself.
    if (this.title.trim().length > 0 && this.title.trim().toLowerCase() !== this.type.toLowerCase()) {
      out['customLabel'] = this.title.trim();
    }
    out['street'] = this.street;
    out['city'] = this.city;
    out['state'] = this.state;
    out['zipCode'] = this.zipCode;
    if (this.contactPhone != null) out['phone'] = this.contactPhone;
    // Null says "the account holder", and clears a receiver saved before.
    out['contactName'] = this.contactName;
    if (this.latitude != null) out['latitude'] = this.latitude;
    if (this.longitude != null) out['longitude'] = this.longitude;
    return out;
  }

  /**
   * Body for the order payload's `address` (GeoJSON `[lng, lat]`).
   * [phone] overrides the saved contact number — set when the order is for
   * someone else, so the rider calls the person receiving it.
   */
  toOrderPayload({ customerName, phone }: { customerName?: string | null; phone?: string | null } = {}): Json {
    const out: Json = { label: this.type };
    if (customerName != null) out['name'] = customerName;
    out['street'] = this.street;
    out['city'] = this.city;
    out['state'] = this.state;
    out['zipCode'] = this.zipCode;
    const ph = phone ?? this.contactPhone;
    if (ph != null) out['phone'] = ph;
    if (this.latitude != null && this.longitude != null) {
      out['location'] = {
        type: 'Point',
        coordinates: [this.longitude, this.latitude],
      };
    }
    return out;
  }

  /**
   * Every field, not just the display ones.
   *
   * This used to omit street/city/state/zipCode and the coordinates, so they
   * silently reverted to their `''`/null defaults. `setDefaultAddress` rebuilds
   * the whole list through here, so one tap on "Change address" emptied the
   * street on every saved address and the next `POST /food/orders` came back
   * "Street required" — with the address still reading correctly on screen,
   * because `fullAddress` survived.
   */
  copyWith(p: Partial<AddressModelParams> = {}): AddressModel {
    return new AddressModel({
      id: p.id ?? this.id,
      title: p.title ?? this.title,
      fullAddress: p.fullAddress ?? this.fullAddress,
      type: p.type ?? this.type,
      isDefault: p.isDefault ?? this.isDefault,
      contactName: p.contactName ?? this.contactName,
      contactPhone: p.contactPhone ?? this.contactPhone,
      street: p.street ?? this.street,
      city: p.city ?? this.city,
      state: p.state ?? this.state,
      zipCode: p.zipCode ?? this.zipCode,
      latitude: p.latitude ?? this.latitude,
      longitude: p.longitude ?? this.longitude,
    });
  }
}
