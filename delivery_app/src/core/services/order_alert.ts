import { AppState } from 'react-native';
import { HapticService } from './haptic_service';
import { SoundService } from './sound_service';

/**
 * The incoming-order alarm: looping ringtone + haptic pattern, started and
 * stopped as one thing.
 *
 * They are bundled deliberately. The two used to be raised separately, and
 * every exit path (accept, reject, expiry, cancellation, another partner
 * claiming it, the alert being dismissed) then had to remember to silence
 * both — one missed call and the rider is left with a phone that keeps
 * buzzing after the order is gone. One start, one stop, nothing to forget.
 */
export class OrderAlert {
  private constructor() {}

  private static _hapticTimer: ReturnType<typeof setInterval> | null = null;

  /**
   * The pattern pulses rather than vibrating continuously, and stops on its
   * own after this many pulses even if nothing ever calls [stop] — a runaway
   * vibration is worse than a missed order.
   */
  private static readonly _maxPulses = 12;
  private static readonly _pulseGap = 1200;

  /** Waiting for the app to come to the front before ringing (see [start]). */
  private static _deferred: { remove: () => void } | null = null;

  static async start({ source }: { source: string }): Promise<void> {
    OrderAlert._deferred?.remove();
    OrderAlert._deferred = null;
    // In the background the native card is up and rings itself; the in-app
    // card behind it ringing too was the double ring. It rings when the app
    // comes to the front (which takes the native card and its ringtone down).
    if (AppState.currentState !== 'active') {
      const sub = AppState.addEventListener('change', (next) => {
        if (next !== 'active') return;
        sub.remove();
        OrderAlert._deferred = null;
        void OrderAlert.start({ source: `${source} (on resume)` });
      });
      OrderAlert._deferred = sub;
      return;
    }

    // Re-entrant by design: a second offer replacing the first restarts the
    // alarm rather than stacking a second player/timer on top of it.
    if (OrderAlert._hapticTimer) clearInterval(OrderAlert._hapticTimer);
    let pulses = 0;
    HapticService.heavy();
    const timer = setInterval(() => {
      if (++pulses >= OrderAlert._maxPulses) {
        clearInterval(timer);
        return;
      }
      HapticService.heavy();
    }, OrderAlert._pulseGap);
    OrderAlert._hapticTimer = timer;

    await SoundService.playRingtone({ source });
  }

  static async stop({ source }: { source: string }): Promise<void> {
    OrderAlert._deferred?.remove();
    OrderAlert._deferred = null;
    if (OrderAlert._hapticTimer) clearInterval(OrderAlert._hapticTimer);
    OrderAlert._hapticTimer = null;
    await SoundService.stopRingtone({ source });
  }
}
