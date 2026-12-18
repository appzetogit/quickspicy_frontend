import { Notifier, NotifierProvider } from '../../../core/state/riverpod';
import { AppAnalytics } from '../../../core/services/app_analytics';
import { Result, AppError } from '../../../core/error/result';
import { authEventBusProvider } from '../../../core/network/auth_event_bus';
import { fcmServiceProvider } from '../../../core/services/fcm_service';
import { socketServiceProvider } from '../../../core/services/socket_service';
import { TokenStorage, tokenStorageProvider } from '../../../core/storage/token_storage';
import { AuthRepository, authRepositoryProvider } from '../data/auth_repository';
import { DeliveryPartner } from '../data/models/delivery_partner';
import { profileRepositoryProvider } from '../../profile/data/profile_repository';
import {
  AuthAuthenticated,
  AuthFailure,
  AuthInitial,
  AuthLoading,
  AuthNeedsRegistration,
  AuthPendingApproval,
  AuthState,
  AuthUnauthenticated,
} from './auth_state';

export class AuthController extends Notifier<AuthState> {
  private _repository!: AuthRepository;
  private _tokenStorage!: TokenStorage;

  build(): AuthState {
    this._repository = this.ref.read(authRepositoryProvider);
    this._tokenStorage = this.ref.read(tokenStorageProvider);

    const sub = this.ref.read(authEventBusProvider).onForceLogout.listen(() => {
      this.ref.read(socketServiceProvider).disconnect();
      // Session refused: the device must stop showing this rider's pushes too.
      void this.ref.read(fcmServiceProvider).removeToken({ server: false });
      this.state = new AuthUnauthenticated();
    });
    this.ref.onDispose(() => sub.cancel());

    queueMicrotask(() => void this.checkAuthStatus());
    return new AuthInitial();
  }

  async checkAuthStatus(): Promise<void> {
    const hasToken = await this._tokenStorage.hasAccessToken();
    if (!hasToken) {
      // Mid-KYC there is no session yet, only the verify-otp registration
      // token. Android often kills the app while the camera is open; without
      // this the relaunch landed on the login screen instead of back in KYC.
      const phone = (await this._tokenStorage.getPendingRegistrationPhone())?.trim() ?? '';
      const registrationToken = (await this._tokenStorage.getRegistrationToken()) ?? '';
      this.state =
        phone.length > 0 && registrationToken.length > 0
          ? new AuthNeedsRegistration(phone)
          : new AuthUnauthenticated();
      return;
    }
    this.state = new AuthLoading();
    const result = await this._repository.getMe();
    await result.when({
      success: async (user: DeliveryPartner) => this._applyPartnerStatus(user),
      failure: async () => this._openWithoutServer(),
    });
  }

  /**
   * The startup check failed. Only a refused session signs the rider out.
   *
   * Any failure here used to — so opening the app with the internet off put
   * the rider on the login screen. A refused session is recognisable: the
   * interceptor clears the tokens when the server rejects them. If they are
   * still here, the server was just unreachable, and the last profile this
   * device saw opens the app instead.
   */
  private async _openWithoutServer(): Promise<void> {
    if (!(await this._tokenStorage.hasAccessToken())) {
      this.state = new AuthUnauthenticated();
      return;
    }
    const cached = await this._tokenStorage.getProfile();
    if (cached != null) {
      try {
        this._applyPartnerStatus(DeliveryPartner.fromJson(JSON.parse(cached) as Record<string, any>));
        return;
      } catch {
        // fall through
      }
    }
    // Nothing saved yet (first launch on this build). The tokens are kept, so
    // the next launch with a connection opens straight in.
    this.state = new AuthUnauthenticated();
  }

  /**
   * Re-reads the rider after they edit their profile, so every screen shows
   * the new name and photo. Only swaps the user in — the socket and the rest
   * of the session are already running and must not be restarted.
   */
  async refreshProfile(): Promise<void> {
    const result = await this._repository.getMe();
    result.when({
      success: (user: DeliveryPartner) => {
        if (this.state instanceof AuthAuthenticated) this.state = new AuthAuthenticated(user);
      },
      failure: () => {},
    });
  }

  private _applyPartnerStatus(user: DeliveryPartner): void {
    if (user.isApproved) {
      this.state = new AuthAuthenticated(user);
      void this._connectRealtime(user);
    } else {
      this.state = new AuthPendingApproval({
        isRejected: user.isRejected,
        rejectionReason: user.rejectionReason,
      });
    }
  }

  private async _connectRealtime(user: DeliveryPartner): Promise<void> {
    const accessToken = await this._tokenStorage.getAccessToken();
    if (accessToken == null || accessToken.length === 0) return;
    this.ref.read(socketServiceProvider).connect({ accessToken, partnerId: user.id });
    void this.ref.read(fcmServiceProvider).registerToken();
    void AppAnalytics.login(user.id);
  }

  requestOtp(phone: string): Promise<Result<string, AppError>> {
    return this._repository.requestOtp(phone);
  }

  async verifyOtp({ phone, otp }: { phone: string; otp: string }): Promise<AuthState> {
    const fcmToken = await this._tokenStorage.getFcmToken();
    const result = await this._repository.verifyOtp({ phone, otp, fcmToken });
    return result.when({
      success: (verifyResult): AuthState => {
        if (verifyResult.needsRegistration) {
          // Prefer the phone the caller verified with: the server echoes back
          // whatever it was sent, and an empty echo used to overwrite a good
          // number ('' is not null, so `?? phone` did not catch it).
          const echoed = verifyResult.phone?.trim() ?? '';
          const verifiedPhone = echoed.length > 0 ? echoed : phone.trim();
          // Survives the app being killed mid-registration.
          void this._tokenStorage.savePendingRegistrationPhone(verifiedPhone);
          if (verifyResult.registrationToken != null && verifyResult.registrationToken.length > 0) {
            void this._tokenStorage.saveRegistrationToken(verifyResult.registrationToken);
          }
          this.state = new AuthNeedsRegistration(verifiedPhone);
        } else if (verifyResult.isLoggedIn && verifyResult.user != null) {
          this._applyPartnerStatus(verifyResult.user);
        } else if (verifyResult.pendingApproval) {
          this.state = new AuthPendingApproval({
            isRejected: verifyResult.isRejected,
            rejectionReason: verifyResult.rejectionReason,
          });
        } else {
          this.state = new AuthUnauthenticated();
        }
        return this.state;
      },
      failure: (error): AuthState => new AuthFailure(error.message),
    });
  }

  /**
   * The phone proved during verify-otp, for a registration screen rebuilt
   * after the in-memory [AuthNeedsRegistration] was lost.
   */
  async pendingRegistrationPhone(): Promise<string> {
    const current = this.state;
    if (current instanceof AuthNeedsRegistration && current.phone.trim().length > 0) {
      return current.phone.trim();
    }
    return (await this._tokenStorage.getPendingRegistrationPhone())?.trim() ?? '';
  }

  /**
   * Sends the KYC form with the `registrationToken` verify-otp issued. A
   * missing or expired token (30 min) fails with [RegistrationExpiredError];
   * the caller sends the rider back to the OTP step.
   */
  async register(formData: FormData): Promise<Result<void, AppError>> {
    const token = await this._tokenStorage.getRegistrationToken();
    if (token == null || token.length === 0) return Result.failure(new RegistrationExpiredError());
    formData.append('registrationToken', token);
    const result = await this._repository.register(formData);
    return result.when({
      success: (user): Result<void, AppError> => {
        void this._tokenStorage.clearPendingRegistrationPhone();
        this._applyPartnerStatus(user);
        return Result.success(undefined);
      },
      failure: (error): Result<void, AppError> =>
        /verif|expired|registration token/i.test(error.message)
          ? Result.failure(new RegistrationExpiredError())
          : Result.failure(error),
    });
  }

  resetToUnauthenticated(): void {
    this.ref.read(socketServiceProvider).disconnect();
    // Leaving KYC (or its token expiring) must not reopen it on next launch.
    void this._tokenStorage.clearPendingRegistrationPhone();
    this.state = new AuthUnauthenticated();
  }

  async logout(): Promise<void> {
    this.state = new AuthLoading();
    // Off duty first, while the session is still valid — otherwise dispatch
    // keeps offering orders to a rider who is no longer there.
    try {
      await this.ref.read(profileRepositoryProvider).updateAvailability(false);
    } catch {
      // Best effort.
    }
    this.ref.read(socketServiceProvider).disconnect();
    const fcmToken = await this.ref.read(fcmServiceProvider).removeToken();
    await this._repository.logout(fcmToken);
    this.state = new AuthUnauthenticated();
  }
}

/** Phone verification for sign-up is missing or past its 30 minutes. */
export class RegistrationExpiredError extends AppError {
  constructor() {
    super('Your phone verification has expired. Please verify your number with OTP again.');
  }
}

export const authControllerProvider = NotifierProvider<AuthController, AuthState>(() => new AuthController());
