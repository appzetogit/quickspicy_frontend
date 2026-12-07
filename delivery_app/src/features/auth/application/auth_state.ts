import type { DeliveryPartner } from '../data/models/delivery_partner';

// Dart `sealed class AuthState` — branch with `instanceof`.
export abstract class AuthState {}

/** Initial state before the startup `/auth/me` check has run. */
export class AuthInitial extends AuthState {}

export class AuthLoading extends AuthState {}

export class AuthUnauthenticated extends AuthState {}

export class AuthNeedsRegistration extends AuthState {
  constructor(readonly phone: string) {
    super();
  }
}

/** Partner exists but `status` isn't `approved` yet. */
export class AuthPendingApproval extends AuthState {
  readonly isRejected: boolean;
  readonly rejectionReason: string | null;
  constructor(p: { isRejected: boolean; rejectionReason?: string | null }) {
    super();
    this.isRejected = p.isRejected;
    this.rejectionReason = p.rejectionReason ?? null;
  }
}

export class AuthAuthenticated extends AuthState {
  constructor(readonly user: DeliveryPartner) {
    super();
  }
}

export class AuthFailure extends AuthState {
  constructor(readonly message: string) {
    super();
  }
}
