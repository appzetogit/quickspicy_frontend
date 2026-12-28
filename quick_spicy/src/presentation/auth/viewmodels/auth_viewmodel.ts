import { AppAnalytics } from '../../../platform/analytics/app_analytics';
import { AsyncData, AsyncNotifier, AsyncNotifierProvider } from '../../../core/state/riverpod';

import { AuthSession } from '../../../data/models/auth_session';
import { UserModel } from '../../../data/models/user_model';
import { authRepositoryProvider } from '../../../di/auth_providers';
import { favoritesRepositoryProvider } from '../../../di/favorites_providers';
import { sessionExpiredProvider } from '../../../di/network_providers';
import { pushServiceProvider } from '../../../di/push_providers';
import type { AuthRepository, OtpRequest } from '../../../domain/repository/auth_repository';
import { favoritesViewModelProvider } from '../../favorites/viewmodels/favorites_viewmodel';

function _authLog(message: string) {
  if (__DEV__) console.log(`[AUTH] ${message}`);
}

/// Holds the authenticated user, or null for guest mode.
///
/// State is restored from the encrypted token store on cold start, so a logged-in
/// user never sees the login screen again until the refresh token actually dies.
export class AuthViewModel extends AsyncNotifier<UserModel | null> {
  private _repository!: AuthRepository; // re-assigned on every rebuild

  /// Last error surfaced by an auth action, for screens to render inline
  /// without flipping the whole provider into an error state (which would
  /// unmount the form).
  lastError: string | null = null;

  async build(): Promise<UserModel | null> {
    this._repository = this.ref.watch(authRepositoryProvider);

    // The network layer bumps this when a refresh fails — drop to guest mode.
    this.ref.listen(sessionExpiredProvider, () => {
      this.state = new AsyncData<UserModel | null>(null);
    });

    const result = await this._repository.restoreSession();
    return result.data ?? null;
  }

  get isLoggedIn(): boolean {
    return this.state.value != null;
  }

  /// Step 1 — send the OTP. Returns the dev-mode code when the backend echoes
  /// it, so staging builds can prefill the field.
  async requestOtp(phone: string): Promise<{ ok: boolean } & OtpRequest> {
    this.lastError = null;
    const result = await this._repository.requestOtp(phone);
    if (!result.isSuccess) this.lastError = result.message ?? null;
    return {
      ok: result.isSuccess,
      devOtp: result.data?.devOtp ?? null,
      otpRequired: result.data?.otpRequired ?? true,
    };
  }

  /// A verification already in flight, so concurrent calls collapse onto it.
  private _verifyInFlight: Promise<AuthSession | null> | null = null;

  /// Step 2 — verify. On success the token pair is persisted and the user is
  /// live. Returns the session so the caller can branch on
  /// [AuthSession.needsProfileSetup].
  ///
  /// **Single-flight.** The OTP is single-use on the backend, so two racing
  /// submissions of the same code would let the first succeed while the second
  /// comes back "OTP not found". Collapsing concurrent calls onto one in-flight
  /// promise guarantees the code is submitted exactly once.
  verifyOtp({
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
  }): Promise<AuthSession | null> {
    const inFlight = this._verifyInFlight;
    if (inFlight != null) {
      _authLog('Verify already in progress — reusing the in-flight request');
      return inFlight;
    }
    const future = this._doVerify({ phone, otp, name, referralCode, fcmToken }).finally(() => {
      this._verifyInFlight = null;
    });
    this._verifyInFlight = future;
    return future;
  }

  private async _doVerify({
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
  }): Promise<AuthSession | null> {
    this.lastError = null;
    _authLog('Verifying OTP...');
    const result = await this._repository.verifyOtp({
      phone,
      otp,
      name: name ?? undefined,
      referralCode: referralCode ?? undefined,
      fcmToken: fcmToken ?? undefined,
    });

    if (result.isSuccess && result.data != null) {
      _authLog('OTP verification successful');
      _authLog('Creating session · Saving JWT · Saving User');
      // Single source of truth for auth: the session is only ever set here,
      // and only on a verified success.
      this.state = new AsyncData<UserModel | null>(result.data.user);
      _authLog('Authentication state updated (isLoggedIn = true)');
      void AppAnalytics.login(result.data.user.id);
      return result.data;
    }
    _authLog(`OTP verification failed: ${result.message}`);
    this.lastError = result.message ?? null;
    return null;
  }

  /// Step 3 — profile completion / later edits. Optimistically keeps the
  /// current user on screen and updates Riverpod state.
  async updateProfile({
    name,
    email,
    phone,
    avatarUrl,
    gender,
    dateOfBirth,
    anniversary,
  }: {
    name?: string | null;
    email?: string | null;
    phone?: string | null;
    avatarUrl?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    anniversary?: string | null;
  } = {}): Promise<boolean> {
    this.lastError = null;
    const currentUser = this.state.value ?? null;
    const base = currentUser ?? new UserModel({ id: '' });
    const updatedUser = base.copyWith({
      name: name ?? currentUser?.name ?? undefined,
      email: email ?? currentUser?.email ?? undefined,
      phone: phone ?? currentUser?.phone ?? undefined,
      avatarUrl: avatarUrl ?? currentUser?.avatarUrl ?? undefined,
      gender: gender ?? currentUser?.gender ?? undefined,
      dateOfBirth: dateOfBirth ?? currentUser?.dateOfBirth ?? undefined,
      anniversary: anniversary ?? currentUser?.anniversary ?? undefined,
    });

    // Optimistically update local Riverpod state immediately
    this.state = new AsyncData<UserModel | null>(updatedUser);

    const result = await this._repository.updateProfile({
      name: name ?? undefined,
      email: email ?? undefined,
      gender: gender ?? undefined,
      dateOfBirth: dateOfBirth ?? undefined,
      anniversary: anniversary ?? undefined,
    });
    if (result.isSuccess && result.data != null) {
      this.state = new AsyncData<UserModel | null>(
        result.data.copyWith({
          avatarUrl: avatarUrl ?? result.data.avatarUrl ?? undefined,
          phone: phone ?? result.data.phone ?? undefined,
        }),
      );
      return true;
    }

    // The save failed. Roll the optimistic edit back and report it (a rejected
    // save used to look like it worked and later read "Guest").
    this.state = new AsyncData<UserModel | null>(currentUser);
    this.lastError = result.message ?? null;
    return false;
  }

  /// Pull the freshest profile (after an address change, wallet top-up, etc.).
  async refreshProfile(): Promise<void> {
    const result = await this._repository.getProfile();
    if (result.isSuccess && result.data != null) {
      this.state = new AsyncData<UserModel | null>(result.data);
    }
  }

  /// Clears the session securely and returns to guest mode. App settings stored
  /// outside the token store are untouched.
  ///
  /// Unregisters the push token *before* [AuthRepository.logout] clears the
  /// access token — the backend removal call needs a still-valid Authorization
  /// header.
  async logout({ fcmToken }: { fcmToken?: string | null } = {}): Promise<void> {
    const push = this.ref.read(pushServiceProvider);
    // Belt-and-suspenders: also hand the token to the logout call itself.
    const currentPushToken = fcmToken ?? push.token;
    await push.unregisterToken();
    await this._repository.logout({ fcmToken: currentPushToken ?? undefined });
    // Favourites are cached under a device-wide key, so they would otherwise
    // follow the device into the next account.
    await this.ref.read(favoritesRepositoryProvider).clearLocal();
    this.ref.invalidate(favoritesViewModelProvider);
    this.state = new AsyncData<UserModel | null>(null);
  }

  /// Permanently deletes the account server-side and returns to guest mode.
  /// Returns false (with [lastError] set) if the server call failed.
  async deleteAccount(): Promise<boolean> {
    this.lastError = null;
    // Unregister the push token first — it needs a still-valid Authorization
    // header, same reasoning as in [logout].
    await this.ref.read(pushServiceProvider).unregisterToken();
    const result = await this._repository.deleteAccount();
    if (!result.isSuccess) {
      this.lastError = result.message ?? null;
      return false;
    }
    await this.ref.read(favoritesRepositoryProvider).clearLocal();
    this.ref.invalidate(favoritesViewModelProvider);
    this.state = new AsyncData<UserModel | null>(null);
    return true;
  }
}

export const authViewModelProvider = AsyncNotifierProvider<AuthViewModel, UserModel | null>(
  () => new AuthViewModel(),
);
