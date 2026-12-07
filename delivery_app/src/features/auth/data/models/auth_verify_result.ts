import { DeliveryPartner } from './delivery_partner';

const isMap = (v: unknown): v is Record<string, any> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isTrue = (v: unknown): boolean => v === true || (v != null && String(v).toLowerCase() === 'true');

/**
 * The 3-branch payload returned by `POST /food/auth/delivery/verify-otp`.
 * Always arrives with HTTP 200 — callers must branch on these fields,
 * not the status code.
 */
export class AuthVerifyResult {
  readonly needsRegistration: boolean;
  readonly pendingApproval: boolean;
  readonly isRejected: boolean;
  readonly phone: string | null;
  /** Signed proof the phone was OTP-verified (30 min); required by register. */
  readonly registrationToken: string | null;
  readonly rejectionReason: string | null;
  readonly accessToken: string | null;
  readonly refreshToken: string | null;
  readonly user: DeliveryPartner | null;

  constructor(p: {
    needsRegistration: boolean;
    pendingApproval: boolean;
    isRejected: boolean;
    phone?: string | null;
    registrationToken?: string | null;
    rejectionReason?: string | null;
    accessToken?: string | null;
    refreshToken?: string | null;
    user?: DeliveryPartner | null;
  }) {
    this.needsRegistration = p.needsRegistration;
    this.pendingApproval = p.pendingApproval;
    this.isRejected = p.isRejected;
    this.phone = p.phone ?? null;
    this.registrationToken = p.registrationToken ?? null;
    this.rejectionReason = p.rejectionReason ?? null;
    this.accessToken = p.accessToken ?? null;
    this.refreshToken = p.refreshToken ?? null;
    this.user = p.user ?? null;
  }

  get isLoggedIn(): boolean {
    return this.accessToken != null && this.accessToken.length > 0;
  }

  static fromJson(json: Record<string, any>): AuthVerifyResult {
    const str = (v: unknown) => (v == null ? null : String(v));
    return new AuthVerifyResult({
      needsRegistration: isTrue(json['needsRegistration']),
      pendingApproval: isTrue(json['pendingApproval']),
      isRejected: isTrue(json['isRejected']),
      phone: str(json['phone']),
      registrationToken: str(json['registrationToken']),
      rejectionReason: str(json['rejectionReason']),
      accessToken: str(json['accessToken']),
      refreshToken: str(json['refreshToken']),
      user: isMap(json['user']) ? DeliveryPartner.fromJson(json['user']) : null,
    });
  }
}
