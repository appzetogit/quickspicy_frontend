import type { ApiResponse } from '../../core/network/api_response';
import type { AuthSession } from '../../data/models/auth_session';
import type { UserModel } from '../../data/models/user_model';

export interface OtpRequest {
  /** The code itself, only on dev builds where the backend echoes it. */
  devOtp: string | null;
  /**
   * False when the admin has customer OTPs off (Login Setup): nothing was sent
   * and [NO_OTP_CODE] logs in.
   */
  otpRequired: boolean;
}

/** Sent in place of a code while OTPs are off; the server does not check it then. */
export const NO_OTP_CODE = '0000';

/**
 * Phone-first authentication, matching what the backend actually exposes.
 *
 * There is no "check if phone exists" endpoint — the account is created
 * implicitly at OTP verification and the server reports `isNewUser` back.
 * Callers branch on [AuthSession.needsProfileSetup] to decide whether to run
 * the profile-completion steps.
 */
export abstract class AuthRepository {
  /** Sends an OTP, unless the admin has customer OTPs off. */
  abstract requestOtp(phone: string): Promise<ApiResponse<OtpRequest>>;

  /** Verifies the OTP, persists the token pair, and returns the session. */
  abstract verifyOtp(p: {
    phone: string;
    otp: string;
    name?: string | null;
    referralCode?: string | null;
    fcmToken?: string | null;
  }): Promise<ApiResponse<AuthSession>>;

  /** Current user for the stored token, or an error if there's no session. */
  abstract getProfile(): Promise<ApiResponse<UserModel>>;

  abstract updateProfile(p?: {
    name?: string | null;
    email?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    anniversary?: string | null;
  }): Promise<ApiResponse<UserModel>>;

  /** Restores a session on cold start. Returns null data when the user is a guest. */
  abstract restoreSession(): Promise<ApiResponse<UserModel | null>>;

  /** Clears the session locally and, best-effort, server-side. */
  abstract logout(p?: { fcmToken?: string | null }): Promise<ApiResponse<void>>;

  /** Permanently deletes the account server-side, then clears the local session. */
  abstract deleteAccount(): Promise<ApiResponse<void>>;

  abstract get hasSession(): Promise<boolean>;
}
