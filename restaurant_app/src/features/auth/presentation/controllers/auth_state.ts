import type { RestaurantModel } from "../../domain/restaurant_model";

/**
 * The restaurant partner app's whole auth lifecycle, driven by
 * [AuthController]. The router's redirect logic switches on this
 * (Dart sealed class → abstract class + `instanceof`).
 */
export abstract class AuthState {}

/** Splash hasn't finished checking for a stored session yet. */
export class AuthInitial extends AuthState {}

/** No valid session — show onboarding/login. */
export class AuthLoggedOut extends AuthState {}

/** OTP requested for [phone]; waiting for the code to be entered. */
export class AuthOtpSent extends AuthState {
  constructor(readonly phone: string) {
    super();
  }
}

/** The phone was OTP-verified but no restaurant exists for it yet. */
export class AuthNeedsRegistration extends AuthState {
  constructor(readonly phone: string) {
    super();
  }
}

/** A restaurant exists for this phone but isn't approved yet. */
export class AuthPendingApproval extends AuthState {
  constructor(readonly message: string) {
    super();
  }
}

/** A restaurant exists for this phone but was rejected. */
export class AuthRejected extends AuthState {
  constructor(readonly message: string) {
    super();
  }
}

/** Logged in with an approved restaurant — dashboard is unlocked. */
export class AuthAuthenticated extends AuthState {
  constructor(readonly restaurant: RestaurantModel) {
    super();
  }
}
