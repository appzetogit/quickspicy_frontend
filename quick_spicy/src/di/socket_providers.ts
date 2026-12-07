import { Notifier, NotifierProvider, Provider, StreamProvider } from '../core/state/riverpod';
import { SocketService, type OrderSocketMessage } from '../platform/realtime/socket_service';
import { authViewModelProvider } from '../presentation/auth/viewmodels/auth_viewmodel';
import { apiClientProvider, tokenStorageProvider } from './network_providers';

/**
 * The app's one Socket.IO connection — order tracking and chat both read
 * this instead of opening their own.
 */
export const socketServiceProvider = Provider<SocketService>((ref) => {
  // Read lazily (not watched) so a rebuild elsewhere never tears down the
  // socket and its listeners. The socket reads the stored token on every
  // handshake and renews it through the HTTP layer's own single-flight
  // refresh when the server refuses an expired one.
  const service = new SocketService({
    readAccessToken: () => ref.read(tokenStorageProvider).accessToken,
    refreshAccessToken: () => ref.read(apiClientProvider).refreshAccessToken(),
  });
  ref.onDispose(() => service.dispose());
  return service;
});

/**
 * Order events off the shared socket, as a provider so widgets can
 * `useListen` them instead of managing their own subscription.
 */
export const orderSocketEventsProvider = StreamProvider<OrderSocketMessage>((ref) => {
  return ref.watch(socketServiceProvider).orderEvents;
});

/**
 * Connects the shared socket on login, disconnects on logout. Mounted once
 * from `MainAppShell` (`useWatch`) so it lives for the app's session.
 */
export class SocketConnectionNotifier extends Notifier<boolean> {
  build(): boolean {
    this.ref.listen(authViewModelProvider, (previous, next) => {
      if (previous?.value?.id === next.value?.id) return;
      void this._sync(next.value != null);
    });

    const loggedIn = this.ref.read(authViewModelProvider).value != null;
    if (loggedIn) {
      // Deferred: connecting synchronously here would run inside build(),
      // before this notifier is registered as initialized.
      void Promise.resolve().then(() => this._sync(true));
    }
    return loggedIn;
  }

  private async _sync(loggedIn: boolean): Promise<void> {
    const service = this.ref.read(socketServiceProvider);
    if (loggedIn) {
      const token = await this.ref.read(tokenStorageProvider).accessToken;
      if (token != null && token.length > 0) service.connect(token);
    } else {
      service.disconnect();
    }
    this.state = loggedIn;
  }
}

export const socketConnectionProvider = NotifierProvider<SocketConnectionNotifier, boolean>(
  () => new SocketConnectionNotifier(),
);
