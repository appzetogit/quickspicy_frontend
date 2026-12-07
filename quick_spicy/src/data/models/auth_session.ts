import { UserModel } from './user_model';
import { asBool, asMap, asString, type Json } from './json_utils';

/**
 * Result of `POST /food/auth/user/verify-otp`.
 *
 * The backend has no "does this phone exist" endpoint — account creation is
 * implicit at OTP verification, and [isNewUser] is how the server tells us the
 * account has no usable name yet. That flag is what drives the profile-completion
 * steps after login.
 */
export class AuthSession {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly user: UserModel;
  readonly isNewUser: boolean;

  constructor(p: { accessToken: string; refreshToken: string; user: UserModel; isNewUser: boolean }) {
    this.accessToken = p.accessToken;
    this.refreshToken = p.refreshToken;
    this.user = p.user;
    this.isNewUser = p.isNewUser;
  }

  /**
   * True when we still need to collect profile details before landing the
   * user on the home screen.
   */
  get needsProfileSetup(): boolean {
    return this.isNewUser || !this.user.isProfileComplete;
  }

  static fromJson(json: Json): AuthSession {
    return new AuthSession({
      accessToken: asString(json['accessToken']) ?? '',
      refreshToken: asString(json['refreshToken']) ?? '',
      user: UserModel.fromJson(asMap(json['user'])),
      isNewUser: asBool(json['isNewUser']) ?? false,
    });
  }
}
