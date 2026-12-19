import { AppState } from 'react-native';
import { Notifier, NotifierProvider } from '../../../../core/state/riverpod';
import { navigationRef, router } from '../../../../ui/router';
import { NewOrderOverlayBridge } from '../../../../core/services/new_order_overlay_bridge';
import { liveOrdersControllerProvider } from './live_orders_controller';
import { showIncomingOrderDialog } from '../views/incoming_order_dialog';
import { RejectionReasonSheet } from '../widgets/rejection_reason_sheet';
import { ApiException } from '../../../../core/network/api_exception';
import { AppColors } from '../../../../config/theme/app_colors';
import { showSnackBar } from '../../../../ui/overlay';

function log(message: string) {
  console.log(`[NEW_ORDER] ${message}`);
}

/// Picks up what the native overlay left behind: the order the restaurant
/// tapped, and any they rejected while the app was not running.
///
/// Separate from the overlay bridge, which is pure platform plumbing — this is
/// the part that knows what accepting an order actually means.
export class IncomingOrderHandoff extends Notifier<void> {
  /// Orders already answered this session.
  ///
  /// The guard lives here rather than in the transport handlers because there
  /// are three ways in — the FCM push, the `new_order` socket event, and this
  /// overlay handoff — and the same order routinely arrives on more than one.
  /// Without a single shared set, resuming the app after accepting on the
  /// overlay re-raises the dialog for an order that is already taken.
  private readonly resolved = new Set<string>();

  /// Orders whose reject reason sheet is open. The same order arriving on
  /// the socket or a push meanwhile must not raise the ringing dialog over it:
  /// that ring outlived the reject until the dialog's 5-second poll noticed.
  private readonly answering = new Set<string>();

  /// Close callbacks of the in-app dialogs on screen, by order id, so an
  /// answer from the lock-screen card can take its dialog down at once.
  private readonly openDialogs = new Map<string, () => void>();

  registerDialog(orderId: string, close: () => void): void {
    this.openDialogs.set(orderId, close);
  }
  unregisterDialog(orderId: string): void {
    this.openDialogs.delete(orderId);
  }

  /// Orders whose dialog has been opened this session, so a background refresh
  /// asks about each waiting order once. Opening the app asks again.
  private readonly raised = new Set<string>();
  hasRaised(orderId: string): boolean {
    return this.raised.has(orderId);
  }

  /// One dialog at a time, the rest in line. A second order arriving while the
  /// first was on screen used to be dropped, and timed out unseen.
  private readonly dialogQueue: string[] = [];
  private dialogOnScreen: string | null = null;

  private async runDialogs(orderId: string): Promise<void> {
    if (this.dialogOnScreen === orderId || this.dialogQueue.includes(orderId)) return;
    this.raised.add(orderId);
    this.dialogQueue.push(orderId);
    if (this.dialogOnScreen != null) {
      log(`${orderId} waits behind ${this.dialogOnScreen}`);
      return;
    }
    while (this.dialogQueue.length > 0) {
      const next = this.dialogQueue.shift()!;
      if (this.resolved.has(next) || this.answering.has(next)) continue;
      this.dialogOnScreen = next;
      try {
        await showIncomingOrderDialog({ orderId: next });
        // The closing dialog stops the ring as it unmounts; the next one must
        // start ringing after that, not before.
        if (this.dialogQueue.length > 0) await new Promise((r) => setTimeout(r, 500));
      } catch (e) {
        log(`dialog for ${next} failed: ${e}`);
      } finally {
        this.dialogOnScreen = null;
      }
    }
  }

  /// An answer given on the card that the server never took. It used to fail
  /// without a word and block every later alert for the order, so a restaurant
  /// believed it had accepted an order that then timed out.
  private async answerFailed(orderId: string, what: string, e: unknown): Promise<void> {
    log(`${what} from overlay failed for ${orderId}: ${e}`);
    this.resolved.delete(orderId);
    this.answering.delete(orderId);
    this.raised.delete(orderId);
    await this.ref.read(liveOrdersControllerProvider.notifier).refresh();
    if (!(await this.whenNavigatorReady())) return;
    showSnackBar({
      message: e instanceof ApiException ? e.message : `Could not ${what} the order. Please try again.`,
      backgroundColor: AppColors.error,
    });
    const order = this.ref.read(liveOrdersControllerProvider).value?.find((o) => o.id === orderId);
    if (order?.orderStatus === 'created') await this.showById(orderId);
  }

  build(): void {}

  /// Removes and returns the close callback for [orderId] (Dart `Map.remove`).
  private takeDialog(orderId: string): (() => void) | undefined {
    const close = this.openDialogs.get(orderId);
    this.openDialogs.delete(orderId);
    return close;
  }

  /// Marks [orderId] finished with, wherever it is showing.
  private resolve(orderId: string): void {
    log(`resolved ${orderId}`);
    this.resolved.add(orderId);
    this.takeDialog(orderId)?.();
    // The floating card must never outlive the decision that answered it.
    void NewOrderOverlayBridge.dismiss();
  }

  /// Raises the in-app dialog for an order the restaurant tapped on the
  /// overlay, or accepts it outright when they hit ACCEPT there.
  ///
  /// Only the id crosses over, so the order is fetched fresh — which is the
  /// right thing anyway: by the time they tap, the order may already be gone.
  async showById(
    orderId: string,
    {
      autoAccept = false,
      prepMinutes,
      autoReject = false,
      fromLiveEvent = false,
    }: { autoAccept?: boolean; prepMinutes?: number | null; autoReject?: boolean; fromLiveEvent?: boolean } = {},
  ): Promise<void> {
    if (orderId === '') {
      log('DROPPED: handoff carried no order id');
      return;
    }
    // A socket or push while the app is in the background: the lock-screen
    // card and the notification carry that order. Building the dialog behind
    // them meant it was waiting on screen when REJECT on the card opened the
    // app for the reason sheet.
    if (fromLiveEvent && AppState.currentState !== 'active') {
      log(`DROPPED ${orderId}: app not in front, the card has it`);
      return;
    }
    // Answered on the card: only its reason sheet (or nothing) may follow,
    // never the Accept/Reject dialog. Claimed before any awaiting, and any
    // dialog already up for it is closed.
    if (autoReject || autoAccept) {
      this.answering.add(orderId);
      this.takeDialog(orderId)?.();
    }
    if (this.resolved.has(orderId)) {
      log(`DROPPED ${orderId}: already resolved this session`);
      return;
    }
    if (this.answering.has(orderId) && !autoReject && !autoAccept) {
      log(`DROPPED ${orderId}: its reject sheet is open`);
      return;
    }

    // REJECT on the overlay opens the app for one reason only: to ask why.
    //
    // The card cannot show the reason sheet itself and cannot call the API, so
    // the decision travels here as a flag. Nothing is sent until a reason comes
    // back — backing out of the sheet leaves the order untouched and still
    // inside its acceptance window, which is the point of asking first.
    if (autoReject) {
      const ready = await this.whenNavigatorReady();
      if (!ready) {
        log(`DROPPED reject for ${orderId}: no navigator after waiting`);
        this.answering.delete(orderId);
        return;
      }
      let reason: string | null | undefined;
      try {
        reason = await RejectionReasonSheet.show();
      } finally {
        this.answering.delete(orderId);
      }
      if (reason == null) {
        log(`rejection cancelled for ${orderId} — order left as it was`);
        return;
      }
      this.resolve(orderId);
      try {
        await this.ref
          .read(liveOrdersControllerProvider.notifier)
          .updateStatus(orderId, 'cancelled_by_restaurant', { note: reason });
        log(`rejected ${orderId}: ${reason}`);
      } catch (e) {
        await this.answerFailed(orderId, 'reject', e);
      }
      return;
    }

    // ACCEPT on the overlay is the decision, not a request to be asked again.
    //
    // Raising the dialog and accepting behind it makes the restaurant watch
    // their own Accept button reappear for a beat — and on a slow network,
    // long enough to tap it twice. The order goes straight to the API and the
    // app lands on Orders; the dialog is never built.
    if (autoAccept) {
      log(`accepting ${orderId} from the overlay — skipping the dialog`);
      this.resolve(orderId);
      let failure: unknown = null;
      // Deliberately NOT behind the navigator wait below: the accept is a race
      // against the acceptance deadline and against another cancellation, and
      // it does not need a screen to succeed.
      try {
        await this.ref
          .read(liveOrdersControllerProvider.notifier)
          .updateStatus(orderId, 'confirmed', { packingMinutes: prepMinutes });
      } catch (e) {
        failure = e ?? new Error('unknown');
      }
      // Home, where the accepted order now sits at the top of the live
      // orders; its eye button opens the details when the kitchen wants them.
      if (await this.whenNavigatorReady()) {
        router.go('/orders');
      }
      // The order was cancelled first, or the network dropped: say so, and ask
      // again if it is still waiting.
      if (failure != null) await this.answerFailed(orderId, 'accept', failure);
      return;
    }

    if (!(await this.whenNavigatorReady())) {
      log(`DROPPED ${orderId}: no navigator after waiting`);
      return;
    }
    // Re-check rather than trusting the guard at the top of this method: the
    // overlay's ACCEPT tap can resolve this same order while this call was
    // still waiting on the navigator above — without this, the dialog opened
    // for an order the restaurant already answered from the background card.
    if (this.resolved.has(orderId) || this.answering.has(orderId)) {
      log(`DROPPED ${orderId}: resolved while waiting for the navigator`);
      return;
    }
    await this.runDialogs(orderId);
  }

  /// The navigator once the app is past the splash.
  ///
  /// A cold start from the overlay runs this before the first frame: the
  /// navigator has no state yet, and the splash is still resolving the
  /// session and about to `go('/orders')`. Checking once returns false and
  /// the handoff is silently lost — which is the whole "Accept did nothing
  /// when the app was closed" case. Polling instead of a fixed delay means a
  /// fast device is not made to wait and a slow one still works. A cold start
  /// from the card's REJECT raised the reason sheet over the splash, whose
  /// go('/orders') then tore it down: the sheet vanished and the reject never
  /// happened.
  private async whenNavigatorReady(): Promise<boolean> {
    for (let attempt = 0; attempt < 50; attempt++) {
      if (navigationRef.isReady() && router.currentPath !== '/') return true;
      await new Promise((r) => setTimeout(r, 200));
    }
    return false;
  }

  /// Reports rejections made on the overlay while the app was not running.
  ///
  /// Best effort — the backend's acceptance timeout covers any that fail.
  async flushOverlayRejections(): Promise<void> {
    const pending = await NewOrderOverlayBridge.takePendingRejections();
    for (const orderId of pending) {
      log(`flushing overlay rejection for ${orderId}`);
      this.resolved.add(orderId);
      try {
        await this.ref.read(liveOrdersControllerProvider.notifier).updateStatus(orderId, 'cancelled_by_restaurant');
      } catch (e) {
        log(`rejection flush failed for ${orderId}: ${e}`);
        this.resolved.delete(orderId);
      }
    }
  }

  /// Both halves of the handoff, in the order they have to happen: rejections
  /// first so a queued decline cannot be undone by the tap that follows it.
  async consume(): Promise<void> {
    await this.flushOverlayRejections();
    const handoff = await NewOrderOverlayBridge.consumeLaunchOrder();
    if (handoff == null) return;
    await this.showById(handoff.orderId, {
      autoAccept: handoff.autoAccept,
      prepMinutes: handoff.prepMinutes,
      autoReject: handoff.autoReject,
    });
  }
}

export const incomingOrderHandoffProvider = NotifierProvider<IncomingOrderHandoff, void>(
  () => new IncomingOrderHandoff(),
);
