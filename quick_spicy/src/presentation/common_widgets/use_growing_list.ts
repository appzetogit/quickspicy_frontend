import { useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

const STEP = 20;

/**
 * Builds a long list bit by bit: how many rows to draw so far, and the onScroll
 * that adds more well before the bottom is reached. `onEnd` is called there once
 * every row is drawn (to fetch the next page); it must ignore repeated calls. For pages whose rows sit
 * inside one ScrollView with other content.
 */
export function useGrowingList(total: number, onEnd?: () => void) {
  const [shown, setShown] = useState(STEP);
  const onScroll = ({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const left = e.contentSize.height - e.contentOffset.y - e.layoutMeasurement.height;
    if (left >= e.layoutMeasurement.height * 2) return;
    if (shown < total) setShown(shown + STEP);
    else onEnd?.();
  };
  return { shown, onScroll };
}
