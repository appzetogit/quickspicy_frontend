/**
 * Flutter `PopScope(canPop: false, onPopInvokedWithResult: ...)` →
 *   usePopScope({ canPop: false, onPopInvoked: (didPop) => { ... } })
 *
 * Intercepts the Android hardware/gesture back button while the calling
 * screen is focused and disables the iOS swipe-back gesture when canPop is
 * false. Programmatic `router.pop()` is never blocked (same as Flutter's
 * Navigator.pop ignoring PopScope).
 */
import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';

export function usePopScope(opts: { canPop: boolean; onPopInvoked?: (didPop: boolean) => void }) {
  const focused = useIsFocused();
  const navigation = useNavigation<any>();
  const ref = useRef(opts);
  ref.current = opts;

  useEffect(() => {
    try {
      navigation.setOptions({ gestureEnabled: opts.canPop });
    } catch {
      // not inside a navigator
    }
  }, [navigation, opts.canPop]);

  useEffect(() => {
    if (!focused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const o = ref.current;
      if (o.canPop) {
        o.onPopInvoked?.(true);
        return false;
      }
      o.onPopInvoked?.(false);
      return true;
    });
    return () => sub.remove();
  }, [focused]);
}
