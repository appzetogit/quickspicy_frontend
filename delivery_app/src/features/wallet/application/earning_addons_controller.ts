/** Port of features/wallet/application/earning_addons_controller.dart. */
import { AppState, type AppStateStatus } from 'react-native';
import { AsyncData, AsyncNotifier, AsyncNotifierProvider, Notifier, NotifierProvider } from '../../../core/state/riverpod';
import { fcmServiceProvider } from '../../../core/services/fcm_service';
import { EarningAddon, AddonStatus } from '../data/models/earning_addon_model';
import { walletRepositoryProvider } from '../data/wallet_repository';
import { goRouterProvider } from '../../../core/router/app_router';
import { mainTabIndexProvider } from '../../main/presentation/screens/main_screen';
import { showSnackBar, type SnackBarOptions } from '../../../ui/overlay';
import { rupees } from '../../../core/utils/money';

/**
 * Shows a message from anywhere — used for the incentive pushes, which can
 * arrive while any screen is open. (Dart: a ScaffoldMessenger GlobalKey handed
 * to MaterialApp; RN: the app-wide snackbar host rendered by main.tsx.)
 */
export const appMessengerKey: {
  currentState: { showSnackBar: (opts: SnackBarOptions) => void } | null;
} = {
  currentState: { showSnackBar: (opts) => showSnackBar(opts) },
};

class _Tick extends Notifier<number> {
  build(): number {
    return 0;
  }
  bump(): void {
    this.state++;
  }
}

/**
 * Bumped when the wallet balance may have changed (an incentive was paid), so
 * screens holding a wallet copy know to reload it.
 */
export const walletRefreshTickProvider = NotifierProvider<_Tick, number>(() => new _Tick());

export class EarningAddonsController extends AsyncNotifier<EarningAddon[]> {
  private static readonly _onlineHoursTick = 5 * 60 * 1000;

  async build(): Promise<EarningAddon[]> {
    // AppLifecycleListener(onResume: refresh).
    let lastState: AppStateStatus = AppState.currentState;
    const lifecycle = AppState.addEventListener('change', (next) => {
      if (next === 'active' && lastState !== 'active') void this.refresh();
      lastState = next;
    });
    const ticker = setInterval(() => {
      const running =
        this.state.value?.some((a) => a.isOnlineHours && a.status === AddonStatus.inProgress) ?? false;
      if (running) void this.refresh();
    }, EarningAddonsController._onlineHoursTick);
    const fcm = this.ref.read(fcmServiceProvider);
    const received = fcm.onNotificationReceived.listen((d: Record<string, any>) => this._onPush(d));
    const tapped = fcm.onNotificationTap.listen((d: Record<string, any>) => this._onTap(d));
    this.ref.onDispose(() => {
      lifecycle.remove();
      clearInterval(ticker);
      received.cancel();
      tapped.cancel();
    });
    return this._fetch();
  }

  private async _fetch(): Promise<EarningAddon[]> {
    const result = await this.ref.read(walletRepositoryProvider).getActiveEarningAddons();
    return result.when({ success: (list) => list, failure: () => [] as EarningAddon[] });
  }

  async refresh(): Promise<void> {
    const result = await this.ref.read(walletRepositoryProvider).getActiveEarningAddons();
    result.when({
      success: (list) => {
        this.state = new AsyncData(list);
      },
      failure: () => {}, // keep the last value on screen
    });
  }

  /**
   * A tapped incentive push opens Earnings, where every offer and its
   * status is listed.
   */
  private _onTap(data: Record<string, any>): void {
    const type = data['type']?.toString();
    if (type !== 'incentive_credited' && type !== 'incentive_rejected') return;
    this.ref.read(goRouterProvider).go('/main');
    this.ref.read(mainTabIndexProvider.notifier).setIndex(1);
    if (type === 'incentive_credited') {
      this.ref.read(walletRefreshTickProvider.notifier).bump();
    }
    void this.refresh();
  }

  private _onPush(data: Record<string, any>): void {
    const type = data['type']?.toString();
    if (type !== 'incentive_credited' && type !== 'incentive_rejected') return;

    let message: string;
    if (type === 'incentive_credited') {
      const rawAmount = `${data['amount'] ?? ''}`.trim();
      const amount = rawAmount.length === 0 || Number.isNaN(Number(rawAmount)) ? null : Number(rawAmount);
      message =
        amount != null
          ? `${rupees(amount)} incentive added to your pocket`
          : 'Your incentive has been added to your pocket';
      this.ref.read(walletRefreshTickProvider.notifier).bump();
    } else {
      const reason = `${data['reason'] ?? ''}`.trim();
      message = reason.length === 0 ? 'Your incentive claim was not approved' : `Incentive not approved: ${reason}`;
    }
    appMessengerKey.currentState?.showSnackBar({ message, durationMs: 4000 });
    void this.refresh();
  }
}

/**
 * The rider's live incentive offers — one source for Home and Earnings, so
 * the two cannot disagree about progress.
 *
 * Refreshed:
 *  * on app resume;
 *  * when an incentive push arrives (`incentive_credited` / `_rejected`);
 *  * after the rider marks an order delivered (the server has just re-checked
 *    the target) — see [refresh];
 *  * every 5 minutes while an online-hours offer is in progress, so its bar
 *    moves while the rider stays online.
 * A failed refresh keeps the last list on screen.
 */
export const earningAddonsProvider = AsyncNotifierProvider<EarningAddonsController, EarningAddon[]>(
  () => new EarningAddonsController(),
);
