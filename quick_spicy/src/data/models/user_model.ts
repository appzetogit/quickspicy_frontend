import { ApiConfig } from '../../core/config/api_config';
import { asBool, asString, isMap, str, tryParseDouble, type Json } from './json_utils';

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

export interface UserModelParams {
  id: string;
  name?: string;
  email?: string;
  phone?: string | null;
  countryCode?: string;
  avatarUrl?: string | null;
  gender?: string;
  dateOfBirth?: string | null;
  anniversary?: string | null;
  referralCode?: string;
  referredBy?: string | null;
  referralCount?: number;
  isVerified?: boolean;
  isActive?: boolean;
  role?: string;
  walletBalance?: number;
}

/**
 * The authenticated user, mapped from `GET /food/user/profile` and the
 * `verify-otp` response (both return the same document).
 *
 * Field names match what the existing screens already read. Values that the
 * backend owns elsewhere (wallet balance) default to zero rather than a
 * hardcoded figure — the wallet endpoint supplies the real number.
 */
export class UserModel {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly phone: string | null;
  readonly countryCode: string;

  /** Absolute URL — relative `/uploads/...` paths are resolved on parse. */
  readonly avatarUrl: string | null;

  readonly gender: string;
  readonly dateOfBirth: string | null;
  readonly anniversary: string | null;

  readonly referralCode: string;
  readonly referredBy: string | null;
  readonly referralCount: number;

  readonly isVerified: boolean;
  readonly isActive: boolean;
  readonly role: string;

  /** Supplied by `GET /food/user/wallet`, not by the user document. */
  readonly walletBalance: number;

  constructor(p: UserModelParams) {
    this.id = p.id;
    this.name = p.name ?? '';
    this.email = p.email ?? '';
    this.phone = p.phone ?? null;
    this.countryCode = p.countryCode ?? '+91';
    this.avatarUrl = p.avatarUrl ?? null;
    this.gender = p.gender ?? '';
    this.dateOfBirth = p.dateOfBirth ?? null;
    this.anniversary = p.anniversary ?? null;
    this.referralCode = p.referralCode ?? '';
    this.referredBy = p.referredBy ?? null;
    this.referralCount = p.referralCount ?? 0;
    this.isVerified = p.isVerified ?? false;
    this.isActive = p.isActive ?? true;
    this.role = p.role ?? 'USER';
    this.walletBalance = p.walletBalance ?? 0.0;
  }

  /**
   * A brand-new account comes back with no usable name — that's what drives
   * the "complete your profile" step after OTP.
   */
  get isProfileComplete(): boolean {
    return this.name.trim().length > 0;
  }

  get displayName(): string {
    return this.name.trim().length > 0 ? this.name.trim() : 'Guest';
  }

  copyWith(p: Partial<UserModelParams> = {}): UserModel {
    return new UserModel({
      id: p.id ?? this.id,
      name: p.name ?? this.name,
      email: p.email ?? this.email,
      phone: p.phone ?? this.phone,
      countryCode: p.countryCode ?? this.countryCode,
      avatarUrl: p.avatarUrl ?? this.avatarUrl,
      gender: p.gender ?? this.gender,
      dateOfBirth: p.dateOfBirth ?? this.dateOfBirth,
      anniversary: p.anniversary ?? this.anniversary,
      referralCode: p.referralCode ?? this.referralCode,
      referredBy: p.referredBy ?? this.referredBy,
      referralCount: p.referralCount ?? this.referralCount,
      isVerified: p.isVerified ?? this.isVerified,
      isActive: p.isActive ?? this.isActive,
      role: p.role ?? this.role,
      walletBalance: p.walletBalance ?? this.walletBalance,
    });
  }

  static fromJson(json: Json): UserModel {
    const image = json['profileImage'];
    // profileImage is a plain string on the user doc, but the API wraps images
    // as { url } elsewhere — accept both so this never bites.
    const imageUrl = isMap(image) ? asString(image['url']) : asString(image);
    const referralCount = _numOrNull(json['referralCount']);

    return new UserModel({
      id: str(json['_id'] ?? json['id'] ?? ''),
      name: asString(json['name'])?.trim() ?? '',
      email: asString(json['email'])?.trim() ?? '',
      phone: asString(json['phone']),
      countryCode: asString(json['countryCode']) ?? '+91',
      avatarUrl: imageUrl == null || imageUrl.length === 0 ? null : ApiConfig.resolveMedia(imageUrl),
      gender: asString(json['gender']) ?? '',
      dateOfBirth: asString(json['dateOfBirth']),
      anniversary: asString(json['anniversary']),
      referralCode: str(json['referralCode'] ?? ''),
      referredBy: json['referredBy'] != null ? str(json['referredBy']) : null,
      referralCount: referralCount != null ? Math.trunc(referralCount) : 0,
      isVerified: asBool(json['isVerified']) ?? false,
      isActive: asBool(json['isActive']) ?? true,
      role: asString(json['role']) ?? 'USER',
    });
  }

  /**
   * Only the fields `PATCH /food/user/profile` accepts. Nulls are omitted so
   * a partial edit never blanks out untouched fields.
   */
  toUpdatePayload(): Json {
    const map: Json = {};
    if (this.name.length > 0) map['name'] = this.name;
    if (this.email.length > 0) map['email'] = this.email;
    if (this.gender.length > 0) map['gender'] = this.gender;
    if (this.dateOfBirth != null) map['dateOfBirth'] = this.dateOfBirth;
    if (this.anniversary != null) map['anniversary'] = this.anniversary;
    return map;
  }
}
