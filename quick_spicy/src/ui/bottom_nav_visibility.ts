import { useSyncExternalStore } from 'react';

/**
 * Whether the bottom navigation is shown. A scrolling screen hides it while the
 * customer scrolls down through content and brings it back on the way up; the
 * tab shell reads it. Any screen that hides it must show it again when it
 * loses focus, so another tab never opens with the bar gone.
 */
let visible = true;
const listeners = new Set<() => void>();

export function setBottomNavVisible(next: boolean) {
  if (next === visible) return;
  visible = next;
  listeners.forEach((l) => l());
}

export function useBottomNavVisible(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => visible,
  );
}

/**
 * Feed it the scroll offset on every scroll event: down past [minOffset] by
 * more than [threshold] hides the bar, any move up by the same shows it.
 */
export function createScrollDirectionTracker({ threshold = 12, minOffset = 120 } = {}) {
  let last = 0;
  return (y: number) => {
    const dy = y - last;
    if (y <= minOffset) {
      setBottomNavVisible(true);
      last = y;
    } else if (dy > threshold) {
      setBottomNavVisible(false);
      last = y;
    } else if (dy < -threshold) {
      setBottomNavVisible(true);
      last = y;
    }
  };
}
