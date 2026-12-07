export interface DeliveryPartnerParams {
  id: string;
  name: string;
  phone: string;
  status: string;
    email?: string | null;
    countryCode?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    vehicleType?: string | null;
    vehicleName?: string | null;
    vehicleNumber?: string | null;
    panNumber?: string | null;
    aadharNumber?: string | null;
    drivingLicenseNumber?: string | null;
    profilePhoto?: string | null;
    aadharPhoto?: string | null;
    panPhoto?: string | null;
    drivingLicensePhoto?: string | null;
    rejectionReason?: string | null;
    bankAccountHolderName?: string | null;
    bankAccountNumber?: string | null;
    bankIfscCode?: string | null;
    bankName?: string | null;
    upiId?: string | null;
    upiQrCode?: string | null;
    availabilityStatus?: string | null;
    lastLat?: number | null;
    lastLng?: number | null;
    referralCode?: string | null;
    referralCount?: number | null;
    rating?: number | null;
    totalRatings?: number | null;
    deliveryId?: string | null;
}

export class DeliveryPartner {
  readonly id: string;
  readonly name: string;
  readonly phone: string;
  readonly status: string; // pending | approved | rejected | deactivated
  readonly email: string | null;
  readonly countryCode: string | null;
  readonly address: string | null;
  readonly city: string | null;
  readonly state: string | null;
  readonly vehicleType: string | null;
  readonly vehicleName: string | null;
  readonly vehicleNumber: string | null;
  readonly panNumber: string | null;
  readonly aadharNumber: string | null;
  readonly drivingLicenseNumber: string | null;
  readonly profilePhoto: string | null;
  readonly aadharPhoto: string | null;
  readonly panPhoto: string | null;
  readonly drivingLicensePhoto: string | null;
  readonly rejectionReason: string | null;
  readonly bankAccountHolderName: string | null;
  readonly bankAccountNumber: string | null;
  readonly bankIfscCode: string | null;
  readonly bankName: string | null;
  readonly upiId: string | null;
  readonly upiQrCode: string | null;
  readonly availabilityStatus: string | null;
  readonly lastLat: number | null;
  readonly lastLng: number | null;
  readonly referralCode: string | null;
  readonly referralCount: number | null;
  readonly rating: number | null;
  readonly totalRatings: number | null;
  /** Server display code (`deliveryId`, "DP-XXXXXXXX") when sent. */
  readonly deliveryId: string | null;

  constructor(p: DeliveryPartnerParams) {
    this.id = p.id;
    this.name = p.name;
    this.phone = p.phone;
    this.status = p.status;
    this.email = p.email ?? null;
    this.countryCode = p.countryCode ?? null;
    this.address = p.address ?? null;
    this.city = p.city ?? null;
    this.state = p.state ?? null;
    this.vehicleType = p.vehicleType ?? null;
    this.vehicleName = p.vehicleName ?? null;
    this.vehicleNumber = p.vehicleNumber ?? null;
    this.panNumber = p.panNumber ?? null;
    this.aadharNumber = p.aadharNumber ?? null;
    this.drivingLicenseNumber = p.drivingLicenseNumber ?? null;
    this.profilePhoto = p.profilePhoto ?? null;
    this.aadharPhoto = p.aadharPhoto ?? null;
    this.panPhoto = p.panPhoto ?? null;
    this.drivingLicensePhoto = p.drivingLicensePhoto ?? null;
    this.rejectionReason = p.rejectionReason ?? null;
    this.bankAccountHolderName = p.bankAccountHolderName ?? null;
    this.bankAccountNumber = p.bankAccountNumber ?? null;
    this.bankIfscCode = p.bankIfscCode ?? null;
    this.bankName = p.bankName ?? null;
    this.upiId = p.upiId ?? null;
    this.upiQrCode = p.upiQrCode ?? null;
    this.availabilityStatus = p.availabilityStatus ?? null;
    this.lastLat = p.lastLat ?? null;
    this.lastLng = p.lastLng ?? null;
    this.referralCode = p.referralCode ?? null;
    this.referralCount = p.referralCount ?? null;
    this.rating = p.rating ?? null;
    this.totalRatings = p.totalRatings ?? null;
    this.deliveryId = p.deliveryId ?? null;
  }

  /** The one rider id shown anywhere in the app. Same format the backend and
   * admin panel use (`DP-` + last 8 of the id, uppercase). */
  get displayId(): string {
    return displayPartnerId(this);
  }

  get isApproved(): boolean {
    return this.status === 'approved';
  }
  get isRejected(): boolean {
    // GET /food/auth/me reports a rejected rider as 'blocked'.
    return this.status === 'rejected' || this.status === 'blocked';
  }
  get isPending(): boolean {
    return this.status === 'pending';
  }
  get isDeactivated(): boolean {
    return this.status === 'deactivated';
  }
  get isOnline(): boolean {
    return this.availabilityStatus === 'online';
  }

  private static _toDouble(v: any): number | null {
    if (v == null) return null;
    if (typeof v === 'number') return v;
    if (typeof v === 'string') {
      const t = v.trim();
      if (t === '') return null;
      const n = Number(t);
      return Number.isNaN(n) ? null : n;
    }
    return null;
  }

  private static _toInt(v: any): number | null {
    if (v == null) return null;
    if (typeof v === 'number') return Math.trunc(v);
    if (typeof v === 'string') {
      const t = v.trim();
      return /^[+-]?\d+$/.test(t) ? parseInt(t, 10) : null;
    }
    return null;
  }

  private static _str(v: any): string | null {
    if (v == null) return null;
    return String(v);
  }

  static fromJson(json: Record<string, any>): DeliveryPartner {
    return new DeliveryPartner({
      id: String(json['_id'] ?? json['id'] ?? ''),
      name: DeliveryPartner._str(json['name']) ?? '',
      phone: DeliveryPartner._str(json['phone']) ?? '',
      status: DeliveryPartner._str(json['status']) ?? 'pending',
      email: DeliveryPartner._str(json['email']),
      countryCode: DeliveryPartner._str(json['countryCode']),
      address: DeliveryPartner._str(json['address']),
      city: DeliveryPartner._str(json['city']),
      state: DeliveryPartner._str(json['state']),
      vehicleType: DeliveryPartner._str(json['vehicleType']),
      vehicleName: DeliveryPartner._str(json['vehicleName']),
      vehicleNumber: DeliveryPartner._str(json['vehicleNumber']),
      panNumber: DeliveryPartner._str(json['panNumber']),
      aadharNumber: DeliveryPartner._str(json['aadharNumber']),
      drivingLicenseNumber: DeliveryPartner._str(json['drivingLicenseNumber']),
      profilePhoto: DeliveryPartner._str(json['profilePhoto']),
      aadharPhoto: DeliveryPartner._str(json['aadharPhoto']),
      panPhoto: DeliveryPartner._str(json['panPhoto']),
      drivingLicensePhoto: DeliveryPartner._str(json['drivingLicensePhoto']),
      rejectionReason: DeliveryPartner._str(json['rejectionReason']),
      bankAccountHolderName: DeliveryPartner._str(json['bankAccountHolderName']),
      bankAccountNumber: DeliveryPartner._str(json['bankAccountNumber']),
      bankIfscCode: DeliveryPartner._str(json['bankIfscCode']),
      bankName: DeliveryPartner._str(json['bankName']),
      upiId: DeliveryPartner._str(json['upiId']),
      upiQrCode: DeliveryPartner._str(json['upiQrCode']),
      availabilityStatus: DeliveryPartner._str(json['availabilityStatus']),
      lastLat: DeliveryPartner._toDouble(json['lastLat']),
      lastLng: DeliveryPartner._toDouble(json['lastLng']),
      referralCode: DeliveryPartner._str(json['referralCode']),
      referralCount: DeliveryPartner._toInt(json['referralCount']),
      rating: DeliveryPartner._toDouble(json['rating']),
      totalRatings: DeliveryPartner._toInt(json['totalRatings']),
      deliveryId: DeliveryPartner._str(json['deliveryId']),
    });
  }

  copyWith(p: { availabilityStatus?: string | null }): DeliveryPartner {
    return new DeliveryPartner({
      ...this,
      availabilityStatus: p.availabilityStatus ?? this.availabilityStatus,
    });
  }
}

/** `DP-XXXXXXXX`: the backend's `deliveryId` when present, else derived from
 * the id exactly as the backend/admin derive it. '—' with no partner. */
export function displayPartnerId(p: { id?: string | null; deliveryId?: string | null } | null | undefined): string {
  const code = (p?.deliveryId ?? '').trim();
  if (code.length > 0) return code;
  const id = (p?.id ?? '').trim();
  if (id.length === 0) return '—';
  return `DP-${id.slice(-8).toUpperCase()}`;
}
