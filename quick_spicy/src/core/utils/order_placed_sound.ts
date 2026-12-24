import { Audio } from 'expo-av';

/**
 * The confirmation sound for a placed order: once per order, never for a
 * failed or cancelled one. An order whose payment is still being confirmed
 * waits here, and sounds when the server says it went through.
 */
class OrderPlacedSound {
  private readonly played = new Set<string>();
  private readonly waiting = new Set<string>();

  /** The order went through. Repeats for the same order are silent. */
  placed(orderId: string): void {
    if (orderId.length === 0 || this.played.has(orderId)) return;
    this.played.add(orderId);
    this.waiting.delete(orderId);
    void this.play();
  }

  /** The payment has no answer yet. */
  awaitPayment(orderId: string): void {
    if (orderId.length > 0 && !this.played.has(orderId)) this.waiting.add(orderId);
  }

  /** A waited-for order's status as the server now reports it. */
  onStatus(orderId: string, status: string): void {
    if (!this.waiting.has(orderId) || status.length === 0 || status === 'pending_payment') return;
    if (/cancel|fail|reject|expire/.test(status)) this.waiting.delete(orderId);
    else this.placed(orderId);
  }

  private async play(): Promise<void> {
    try {
      const { sound } = await Audio.Sound.createAsync(require('../../../assets/audio/order_placed.mp3'), { shouldPlay: true });
      sound.setOnPlaybackStatusUpdate((s) => {
        if (s.isLoaded && s.didJustFinish) void sound.unloadAsync().catch(() => {});
      });
    } catch (e) {
      // The order is placed either way; a phone that cannot play it stays silent.
      if (__DEV__) console.log(`Order sound failed: ${e}`);
    }
  }
}

export const orderPlacedSound = new OrderPlacedSound();
