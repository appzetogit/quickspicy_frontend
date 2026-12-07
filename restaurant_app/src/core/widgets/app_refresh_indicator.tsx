import React, { useCallback, useRef, useState } from 'react';
import { RefreshControl } from 'react-native';
import { useProviderRef } from '../state/riverpod';
import { audioServiceProvider } from '../services/audio_service';
import { useAppTheme } from '../../presentation/branding/app_theme';

export interface AppRefreshIndicatorProps {
  onRefresh: () => Promise<void>;
  /** The scrollable; RN draws pull-to-refresh on the scroll view itself, so the
   *  RefreshControl is injected into this element's `refreshControl` prop. */
  child: React.ReactElement;
  displacement?: number;
  color?: string;
  backgroundColor?: string;
}

export function AppRefreshIndicator({
  onRefresh,
  child,
  displacement = 40.0,
  color,
  backgroundColor,
}: AppRefreshIndicatorProps) {
  const ref = useProviderRef();
  const theme = useAppTheme();
  // Flutter's RefreshIndicator defaults to colorScheme.primary / canvas.
  const c = color ?? theme.colorScheme.primary;
  const [refreshing, setRefreshing] = useState(false);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      void ref.read(audioServiceProvider).playRefreshSound();
      await onRefreshRef.current();
    } finally {
      setRefreshing(false);
    }
  }, [ref]);

  const control = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={handleRefresh}
      // RN: displacement → progressViewOffset (Android only).
      progressViewOffset={displacement}
      colors={[c]}
      tintColor={c}
      progressBackgroundColor={backgroundColor ?? theme.canvasColor}
    />
  );
  return React.cloneElement(child as React.ReactElement<any>, { refreshControl: control });
}
