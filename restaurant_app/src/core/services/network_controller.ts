import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

import { Notifier, NotifierProvider } from '../state/riverpod';

export class NetworkController extends Notifier<boolean> {
  private _subscription: (() => void) | null = null;

  build(): boolean {
    this._init();
    this.ref.onDispose(() => {
      this._subscription?.();
    });
    return true;
  }

  private _init(): void {
    // Check initial status
    void NetInfo.fetch().then((results) => {
      this._updateStatus(results);
    });

    // Listen for changes
    this._subscription = NetInfo.addEventListener((s) => this._updateStatus(s));
  }

  private _updateStatus(results: NetInfoState): void {
    // If there is no connection type, we are offline.
    if (results.type === 'none') {
      if (this.state !== false) this.state = false;
    } else {
      if (this.state !== true) this.state = true;
    }
  }
}

export const networkControllerProvider = NotifierProvider<NetworkController, boolean>(() => new NetworkController());
