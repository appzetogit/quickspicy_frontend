import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Height of the floating bottom nav (MainLayoutScreen): 53 item + 5×2 padding. */
export const FLOATING_NAV_HEIGHT = 63;
/** Gap between the nav and the screen's bottom edge, above the system inset. */
export const FLOATING_NAV_MARGIN = 10;

/**
 * Bottom padding a tab screen's scroll content needs so its last row scrolls
 * clear of the floating nav (Flutter's `extendBody` put this into
 * MediaQuery.padding for free; React Native does not).
 */
export function useFloatingNavClearance(extra = 16): number {
  const insets = useSafeAreaInsets();
  return insets.bottom + FLOATING_NAV_MARGIN + FLOATING_NAV_HEIGHT + extra;
}

/** True while the soft keyboard is up (keyboardDidShow / keyboardDidHide). */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}
