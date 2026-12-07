import NetInfo from '@react-native-community/netinfo';
import { Notifier, NotifierProvider } from '../../core/state/riverpod';

/** Riverpod Notifier for monitoring network connectivity status. */
export class NetworkStatusNotifier extends Notifier<boolean> {
  private _timer: ReturnType<typeof setInterval> | null = null;
  private _isChecking = false;

  build(): boolean {
    this._startPeriodicCheck();
    this.ref.onDispose(() => {
      if (this._timer != null) clearInterval(this._timer);
      this._timer = null;
    });
    return true;
  }

  private _startPeriodicCheck() {
    // Deferred one tick: `state` is not readable until build() has returned.
    setTimeout(() => void this.checkConnection(), 0);
    this._timer = setInterval(() => {
      void this.checkConnection();
    }, 5000);
  }

  /**
   * Manually checks internet connectivity.
   *
   * RN: Flutter did a DNS lookup of google.com (3 s timeout); NetInfo's
   * reachability probe is the equivalent — "reachable" when the internet is
   * reachable, or connected while reachability is still unknown.
   */
  async checkConnection(): Promise<boolean> {
    if (this._isChecking) return this.state;
    this._isChecking = true;
    try {
      const result = await Promise.race([
        NetInfo.fetch(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
      ]);
      const hasInternet =
        result.isConnected === true && (result.isInternetReachable == null || result.isInternetReachable === true);
      if (this.ref.mounted && this.state !== hasInternet) {
        this.state = hasInternet;
      }
      return hasInternet;
    } catch (_) {
      if (this.ref.mounted && this.state !== false) {
        this.state = false;
      }
      return false;
    } finally {
      this._isChecking = false;
    }
  }

  /** Signals a connection failure detected from network requests (e.g. HTTP errors). */
  reportOffline() {
    if (this.state) {
      this.state = false;
    }
  }
}

export const networkStatusProvider = NotifierProvider<NetworkStatusNotifier, boolean>(() => {
  return new NetworkStatusNotifier();
});
