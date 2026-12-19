import { AuthFailure, Failure } from '../../core/error/failures';
import { ApiResponse } from '../../core/network/api_response';
import type { TokenStorage } from '../../core/storage/token_storage';
import type { AuthRepository } from '../../domain/repository/auth_repository';
import type { AuthRemoteDataSource } from '../datasources/auth_remote_datasource';
import type { AuthSession } from '../models/auth_session';
import { UserModel } from '../models/user_model';

/**
 * Backend-backed [AuthRepository].
 *
 * Owns token persistence: verify-otp writes the pair, logout clears it. Every
 * typed [Failure] from the network layer is converted into the [ApiResponse]
 * envelope the presentation layer already consumes.
 */
export class AuthRepositoryImpl implements AuthRepository {
  constructor(
    private readonly _remote: AuthRemoteDataSource,
    private readonly _tokens: TokenStorage,
  ) {}

  get hasSession(): Promise<boolean> {
    return this._tokens.hasSession;
  }

  async requestOtp(phone: string): Promise<ApiResponse<string | null>> {
    return this._guard(async () => {
      const digits = phone.replace(/\D/g, '');
      // Ensure any unauthenticated session state is clean before starting OTP verification
      if (!(await this._tokens.hasSession)) {
        await this._tokens.clear();
      }
      const devOtp = await this._remote.requestOtp(digits);
      return ApiResponse.success(devOtp, 'OTP sent');
    });
  }

  async verifyOtp({
    phone,
    otp,
    name,
    referralCode,
    fcmToken,
  }: {
    phone: string;
    otp: string;
    name?: string | null;
    referralCode?: string | null;
    fcmToken?: string | null;
  }): Promise<ApiResponse<AuthSession>> {
    return this._guard(async () => {
      const session = await this._remote.verifyOtp({
        phone: phone.replace(/\D/g, ''),
        otp,
        name,
        referralCode,
        fcmToken,
      });
      await this._tokens.save({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
      });
      // Save the profile now, while there is certainly a connection. Until
      // this existed it was only saved on the next launch, so logging in and
      // then going offline still opened on the login screen.
      void this.getProfile();
      return ApiResponse.success(session, 'Login successful');
    });
  }

  getProfile(): Promise<ApiResponse<UserModel>> {
    return this._guard(async () => {
      const json = await this._remote.getProfileJson();
      // Every good read refreshes the copy used to open the app offline.
      void this._tokens.saveProfile(JSON.stringify(json)).catch(() => {});
      return ApiResponse.success(UserModel.fromJson(json));
    });
  }

  updateProfile({
    name,
    email,
    gender,
    dateOfBirth,
    anniversary,
  }: {
    name?: string | null;
    email?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    anniversary?: string | null;
  } = {}): Promise<ApiResponse<UserModel>> {
    return this._guard(async () => {
      const payload: Record<string, any> = {};
      if (name != null && name.trim().length > 0) payload['name'] = name.trim();
      if (email != null && email.trim().length > 0) payload['email'] = email.trim();
      if (gender != null && gender.length > 0) payload['gender'] = gender;
      if (dateOfBirth != null) payload['dateOfBirth'] = dateOfBirth;
      if (anniversary != null) payload['anniversary'] = anniversary;
      if (Object.keys(payload).length === 0) {
        return ApiResponse.error<UserModel>('Nothing to update');
      }
      const updated = await this._remote.updateProfile(payload);
      // Keeps the offline copy in step, or an offline launch would show the
      // name from before the edit.
      void this.getProfile();
      return ApiResponse.success(updated, 'Profile updated');
    });
  }

  /**
   * Opens the app signed in, if there is a session to open.
   *
   * Only the server saying no ends a session. This used to clear the tokens on
   * any failure to read the profile — so opening the app with the internet
   * off signed the customer out, and they had to log in again once back
   * online. Now an unreachable server falls back to the last profile this
   * device saw, and the session is judged properly on the next request that
   * gets through.
   */
  async restoreSession(): Promise<ApiResponse<UserModel | null>> {
    if (!(await this._tokens.hasSession)) {
      return ApiResponse.success<UserModel | null>(null);
    }
    const saved = await this._savedProfile();
    const fresh = this._remote.getProfileJson().then(async (json) => {
      await this._tokens.saveProfile(JSON.stringify(json));
      return UserModel.fromJson(json);
    });
    try {
      // On a dead connection this took the full 30s timeout behind the splash.
      // With a saved profile, three seconds is enough; if the server then says
      // the session is over, the network layer signs the customer out.
      const late = new Promise<null>((r) => setTimeout(() => r(null), 3000));
      const user = saved == null ? await fresh : await Promise.race([fresh, late]);
      if (user == null) fresh.catch(() => {});
      return ApiResponse.success<UserModel | null>(user ?? saved);
    } catch (f) {
      if (f instanceof AuthFailure) {
        // Refresh already failed and the server rejected the session.
        await this._tokens.clear();
        return ApiResponse.success<UserModel | null>(null, f.message);
      }
      // Offline, timed out, or the server is having a bad moment — none of
      // which says anything about the session. Keep it.
      // Nothing saved yet (first launch on this build): the tokens stay, so the
      // next launch with a connection opens straight in.
      return ApiResponse.success<UserModel | null>(saved);
    }
  }

  private async _savedProfile(): Promise<UserModel | null> {
    try {
      const cached = await this._tokens.profile;
      return cached == null ? null : UserModel.fromJson(JSON.parse(cached) as Record<string, any>);
    } catch (_) {
      return null;
    }
  }

  async logout({ fcmToken }: { fcmToken?: string | null } = {}): Promise<ApiResponse<void>> {
    const refresh = await this._tokens.refreshToken;
    try {
      await this._remote.logout({ refreshToken: refresh, fcmToken });
    } catch (_) {
      // Server-side invalidation is best-effort — the local session must be
      // cleared either way, otherwise a network blip strands the user logged in.
    }
    await this._tokens.clear();
    return ApiResponse.success<void>(undefined, 'Logged out');
  }

  async deleteAccount(): Promise<ApiResponse<void>> {
    return this._guard(async () => {
      await this._remote.deleteAccount();
      await this._tokens.clear();
      return ApiResponse.success<void>(undefined, 'Account deleted');
    });
  }

  /** Converts typed failures into the [ApiResponse] envelope callers expect. */
  private async _guard<T>(run: () => Promise<ApiResponse<T>>): Promise<ApiResponse<T>> {
    try {
      return await run();
    } catch (f) {
      if (f instanceof Failure) return ApiResponse.error<T>(f.message);
      return ApiResponse.error<T>('Something went wrong. Please try again.');
    }
  }
}
