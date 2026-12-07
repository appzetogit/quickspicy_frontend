import axios from "axios";
import { Notifier, NotifierProvider } from "../../../../core/state/riverpod";
import { AppAnalytics } from "../../../../core/services/app_analytics";
import { ApiException } from "../../../../core/network/api_exception";
import { authSessionProvider } from "../../../../core/network/dio_client";
import { tokenStorageProvider } from "../../../../core/providers/core_providers";
import type { TokenStorage } from "../../../../core/storage/token_storage";
import { resetSessionScopedProviders } from "../../../../core/providers/session_reset";
import { fcmServiceProvider } from "../../../../core/services/fcm_service";
import { AuthApi, authApiProvider } from "../../data/auth_api";
import { RestaurantModel } from "../../domain/restaurant_model";
import {
  AuthAuthenticated,
  AuthInitial,
  AuthLoggedOut,
  AuthNeedsRegistration,
  AuthOtpSent,
  AuthPendingApproval,
  AuthRejected,
  AuthState,
} from "./auth_state";

const _pendingApprovalDefaultMessage =
  "Your restaurant registration is pending approval.";
const _rejectedDefaultMessage =
  "Your restaurant registration has been rejected. Please contact support.";

export class AuthController extends Notifier<AuthState> {
  build(): AuthState {
    // A refresh-token failure anywhere in the app forces the session back
    // to logged-out so the router redirects to /login. authSessionProvider
    // is a plain singleton notifier, so we subscribe to it directly.
    const session = this.ref.watch(authSessionProvider);
    const listener = () => this._onSessionExpired();
    session.addListener(listener);
    this.ref.onDispose(() => session.removeListener(listener));
    return new AuthInitial();
  }

  private _onSessionExpired(): void {
    resetSessionScopedProviders(this.ref);
    this.state = new AuthLoggedOut();
  }

  private get _api(): AuthApi {
    return this.ref.read(authApiProvider);
  }

  /**
   * Called once at app start (from the splash screen) to resolve whether a
   * stored session is still valid.
   */
  async checkSession(): Promise<void> {
    const tokenStorage = this.ref.read(tokenStorageProvider);
    const token = await tokenStorage.accessToken;
    if (token == null || token.length === 0) {
      this.state = new AuthLoggedOut();
      return;
    }
    try {
      await this._loadCurrentRestaurantAndSetState();
    } catch {
      await this._openWithoutServer(tokenStorage);
    }
  }

  /**
   * The startup check failed. Only a refused session signs the restaurant
   * out.
   *
   * A refusal is recognisable: the dio interceptor clears the tokens when the
   * server rejects them. If they are still here the server was only
   * unreachable, and the last profile this device saw opens the app instead.
   */
  private async _openWithoutServer(tokenStorage: TokenStorage): Promise<void> {
    const token = await tokenStorage.accessToken;
    if (token == null || token.length === 0) {
      this.state = new AuthLoggedOut();
      return;
    }
    const cached = await tokenStorage.restaurantJson;
    if (cached != null) {
      try {
        const restaurant = RestaurantModel.fromJson(
          JSON.parse(cached) as Record<string, any>,
        );
        await this._applyRestaurant(restaurant);
        return;
      } catch {
        // fall through
      }
    }
    // Nothing saved yet (first launch on this build). The tokens are kept, so
    // the next launch with a connection opens straight in.
    this.state = new AuthLoggedOut();
  }

  async requestOtp(phone: string): Promise<void> {
    await this._api.requestOtp(phone);
    this.state = new AuthOtpSent(phone);
  }

  async verifyOtp({
    phone,
    otp,
  }: {
    phone: string;
    otp: string;
  }): Promise<void> {
    let fcmToken: string | null;
    try {
      fcmToken =
        (await this.ref.read(fcmServiceProvider).currentToken()) ?? null;
    } catch {
      fcmToken = null;
    }

    let result: Record<string, any>;
    try {
      result = await this._api.verifyOtp({ phone, otp, fcmToken });
    } catch (e: any) {
      // Dart caught only DioException (an AxiosError here, or the
      // ApiException the interceptor rejects with).
      if (!axios.isAxiosError(e) && !(e instanceof ApiException)) throw e;
      const message: string =
        e instanceof ApiException
          ? e.message
          : (e as any).error instanceof ApiException
            ? ((e as any).error as ApiException).message
            : e.message || "OTP verification failed";
      const lower = message.toLowerCase();
      if (lower.includes("pending approval")) {
        this.state = new AuthPendingApproval(message);
        return;
      }
      if (lower.includes("rejected")) {
        this.state = new AuthRejected(message);
        return;
      }
      throw e;
    }

    if (result["needsRegistration"] === true) {
      this.state = new AuthNeedsRegistration(phone);
      return;
    }

    const accessToken =
      result["accessToken"] != null ? String(result["accessToken"]) : null;
    const refreshToken =
      result["refreshToken"] != null ? String(result["refreshToken"]) : null;
    if (accessToken == null || refreshToken == null) {
      throw new ApiException(
        "Unexpected response from server. Please try again.",
      );
    }
    await this.ref
      .read(tokenStorageProvider)
      .saveTokens({ accessToken, refreshToken });

    await this._loadCurrentRestaurantAndSetState();
    const fcm = this.ref.read(fcmServiceProvider);
    await fcm.requestPermission();
    await fcm.saveTokenToServer();
  }

  refreshRestaurantProfile(): Promise<void> {
    return this._loadCurrentRestaurantAndSetState();
  }

  private async _loadCurrentRestaurantAndSetState(): Promise<void> {
    const json = await this._api.getCurrentRestaurant();
    const raw = json["restaurant"] ?? json;
    const restaurantJson: Record<string, any> = {
      ...(raw as Record<string, any>),
    };
    const restaurant = RestaurantModel.fromJson(restaurantJson);

    const tokenStorage = this.ref.read(tokenStorageProvider);
    await tokenStorage.saveRestaurantSnapshot({
      id: restaurant.id,
      status: restaurant.status,
    });
    // Kept for opening the app offline — see _openWithoutServer.
    await tokenStorage.saveRestaurantJson(JSON.stringify(restaurantJson));

    await this._applyRestaurant(restaurant);
  }

  private async _applyRestaurant(restaurant: RestaurantModel): Promise<void> {
    if (restaurant.isApproved) {
      // A different restaurant may have been logged in during this same app
      // process — clear out anything it left cached before screens start
      // reading the new one.
      resetSessionScopedProviders(this.ref);
      await this.ref.read(fcmServiceProvider).initForegroundHandling();
      this.state = new AuthAuthenticated(restaurant);
      void AppAnalytics.login(restaurant.id);
    } else if (restaurant.isRejected) {
      this.state = new AuthRejected(
        restaurant.rejectionReason.length > 0
          ? restaurant.rejectionReason
          : _rejectedDefaultMessage,
      );
    } else {
      this.state = new AuthPendingApproval(_pendingApprovalDefaultMessage);
    }
  }

  async logout(): Promise<void> {
    const tokenStorage = this.ref.read(tokenStorageProvider);
    const refreshToken = await tokenStorage.refreshToken;
    try {
      await this.ref.read(fcmServiceProvider).removeTokenFromServer();
      await this._api.logout({ refreshToken });
    } catch {
      // Best-effort — always clear local state regardless.
    }
    await tokenStorage.clear();
    resetSessionScopedProviders(this.ref);
    this.state = new AuthLoggedOut();
  }

  async deleteAccount(): Promise<void> {
    const tokenStorage = this.ref.read(tokenStorageProvider);
    try {
      await this.ref.read(fcmServiceProvider).removeTokenFromServer();
    } catch {
      // ignore
    }
    try {
      await this._api.deleteAccount();
    } finally {
      await tokenStorage.clear();
      resetSessionScopedProviders(this.ref);
      this.state = new AuthLoggedOut();
    }
  }
}

export const authControllerProvider = NotifierProvider<
  AuthController,
  AuthState
>(() => new AuthController());
