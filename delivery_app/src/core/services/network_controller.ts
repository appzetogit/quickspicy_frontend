import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

import { Notifier, NotifierProvider } from '../state/riverpod';

export class NetworkController extends Notifier<boolean> {
  private _subscription: (() => void) | null = null;

  build(): boolean {
    void this._initConnectivity();
    this._subscription = NetInfo.addEventListener((s) => this._updateConnectionStatus(s));

    this.ref.onDispose(() => {
      this._subscription?.();
    });

    // Default to true (connected) until we know otherwise
    return true;
  }

  private async _initConnectivity(): Promise<void> {
    const result = await NetInfo.fetch();
    this._updateConnectionStatus(result);
  }

  private _updateConnectionStatus(result: NetInfoState): void {
    if (result.type === 'none') {
      this.state = false;
    } else {
      this.state = true;
    }
  }
}

export const networkControllerProvider = NotifierProvider<NetworkController, boolean>(() => new NetworkController());
