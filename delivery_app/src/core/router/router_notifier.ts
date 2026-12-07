/** Port of core/router/router_notifier.dart. */
import { Provider, type Ref } from '../state/riverpod';
import type { GoRouterState } from '../../ui/router';
import { authControllerProvider } from '../../features/auth/application/auth_controller';
import {
  AuthAuthenticated,
  AuthFailure,
  AuthInitial,
  AuthLoading,
  AuthNeedsRegistration,
  AuthPendingApproval,
  AuthUnauthenticated,
  type AuthState,
} from '../../features/auth/application/auth_state';

export const _authRoutes = new Set(['/phone-login', '/otp-verify', '/register', '/account-status']);
export const _prelaunchRoutes = new Set(['/']);

/** go_router's `refreshListenable` + `redirect` (a ChangeNotifier). */
export class RouterNotifier {
  private readonly _ref: Ref;
  private readonly _listeners = new Set<() => void>();

  constructor(ref: Ref) {
    this._ref = ref;
    this._ref.listen<AuthState>(authControllerProvider, () => this.notifyListeners());
  }

  addListener(listener: () => void): () => void {
    this._listeners.add(listener);
    return () => this.removeListener(listener);
  }

  removeListener(listener: () => void): void {
    this._listeners.delete(listener);
  }

  notifyListeners(): void {
    for (const l of [...this._listeners]) l();
  }

  redirect(state: GoRouterState): string | null {
    const authState = this._ref.read(authControllerProvider);
    const location = state.matchedLocation;
    const onUnauthedAllowedRoute = _prelaunchRoutes.has(location) || _authRoutes.has(location);

    // Still resolving the startup `/auth/me` check — let the splash
    // screen decide when to move on rather than forcing a route here.
    if (authState instanceof AuthInitial || authState instanceof AuthLoading) return null;
    if (authState instanceof AuthUnauthenticated || authState instanceof AuthFailure) {
      // The status screen only means something while a pending verdict is held.
      // A rider under review has no session (verify-otp issues tokens only once
      // approved), so "Refresh Status" lands here; the way to learn the verdict
      // is to sign in again — approved riders then go straight into the app.
      if (location === '/account-status') return '/phone-login';
      return onUnauthedAllowedRoute ? null : '/phone-login';
    }
    if (authState instanceof AuthNeedsRegistration) return location === '/register' ? null : '/register';
    if (authState instanceof AuthPendingApproval) {
      return location === '/account-status' ? null : '/account-status';
    }
    // Only the auth screens get pushed to /main. The splash ('/') is left
    // alone so its animation can finish — it routes itself when done,
    // which is the same deal the AuthInitial case above already makes.
    if (authState instanceof AuthAuthenticated) return _authRoutes.has(location) ? '/main' : null;
    return null;
  }
}

export const routerNotifierProvider = Provider<RouterNotifier>((ref) => {
  return new RouterNotifier(ref);
});
