/**
 * Port of core/network/auth_event_bus.dart.
 *
 * Broadcasts app-wide auth events (e.g. forced logout on refresh failure)
 * so the router and auth state can react without a direct dependency
 * from the networking layer on the auth feature.
 */
import { Provider, StreamController, type Stream } from '../state/riverpod';

export class AuthEventBus {
  private readonly _forceLogoutController = new StreamController<void>();

  get onForceLogout(): Stream<void> {
    return this._forceLogoutController.stream;
  }

  emitForceLogout(): void {
    this._forceLogoutController.add(undefined);
  }

  dispose(): void {
    this._forceLogoutController.close();
  }
}

export const authEventBusProvider = Provider<AuthEventBus>((ref) => {
  const bus = new AuthEventBus();
  ref.onDispose(() => bus.dispose());
  return bus;
});
