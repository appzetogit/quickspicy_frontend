import { Notifier, NotifierProvider, Provider } from '../core/state/riverpod';
import { ApiClient } from '../core/network/api_client';
import { TokenStorage } from '../core/storage/token_storage';

/** Encrypted token store — single instance, it caches the pair in memory. */
export const tokenStorageProvider = Provider<TokenStorage>((ref) => new TokenStorage());

/**
 * Bumped when the refresh token is dead and the user must be dropped to guest
 * mode. The auth layer watches this instead of the network layer reaching
 * upward into presentation.
 */
export class SessionExpiredNotifier extends Notifier<number> {
  build(): number {
    return 0;
  }

  bump() {
    this.state = this.state + 1;
  }
}

export const sessionExpiredProvider = NotifierProvider<SessionExpiredNotifier, number>(
  () => new SessionExpiredNotifier(),
);

/** The one HTTP client instance for the app. */
export const apiClientProvider = Provider<ApiClient>((ref) => {
  return new ApiClient({
    tokens: ref.watch(tokenStorageProvider),
    onSessionExpired: () => ref.read<SessionExpiredNotifier>(sessionExpiredProvider.notifier).bump(),
  });
});
