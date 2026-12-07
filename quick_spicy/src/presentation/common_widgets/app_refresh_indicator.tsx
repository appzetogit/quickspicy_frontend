import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl } from 'react-native';
import { RefreshAudioPlayer } from '../../core/utils/refresh_audio_player';
import { AppColors, Colors, usePalette } from '../branding/app_colors';
import { useAppTheme } from '../branding/app_theme';

export interface AppRefreshIndicatorProps {
  onRefresh: () => Promise<void>;
  /**
   * The scrollable (ScrollView / FlatList / SectionList / Animated.ScrollView).
   * RN draws pull-to-refresh on the scroll view itself, so the RefreshControl
   * is injected into this element's `refreshControl` prop.
   */
  child?: React.ReactElement;
  children?: React.ReactElement;
}

/**
 * Hook form of [AppRefreshIndicator]: returns the `<RefreshControl>` element
 * for a scroll view's `refreshControl` prop. Use it when the scroll view is
 * not the direct child (e.g. it is created deep inside another component).
 */
export function useAppRefreshControl(onRefresh: () => Promise<void>): React.ReactElement {
  const theme = useAppTheme();
  const palette = usePalette();
  const [refreshing, setRefreshing] = useState(false);
  const isRefreshing = useRef(false);
  const mounted = useRef(true);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    mounted.current = true;
    // Preload audio so there's no stutter when pulled.
    void new RefreshAudioPlayer().init();
    return () => {
      mounted.current = false;
    };
  }, []);

  const handleRefresh = useCallback(async () => {
    if (isRefreshing.current) return; // Prevent duplicate requests
    isRefreshing.current = true;
    setRefreshing(true);

    // Play the audio for the premium feel
    void new RefreshAudioPlayer().play();

    try {
      // Bounded: one request that never answers used to hold the refresh
      // flag for good, and every pull after it was silently ignored.
      await Promise.race([
        onRefreshRef.current(),
        new Promise<void>((_, reject) => setTimeout(() => reject(new Error('timeout')), 20000)),
      ]);
    } catch {
      // Timed out or failed — the screen keeps what it has; the next pull
      // tries again.
    } finally {
      isRefreshing.current = false;
      if (mounted.current) setRefreshing(false);
    }
  }, []);

  const bg = theme.isDark ? AppColors.surfaceDark : palette.bg(Colors.white);
  return (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={handleRefresh}
      colors={[AppColors.primary]}
      tintColor={AppColors.primary}
      progressBackgroundColor={bg}
      progressViewOffset={0}
    />
  );
}

/**
 * A unified pull-to-refresh wrapper for the entire application.
 * Ensures:
 * 1. Only one refresh can happen at a time (debouncing duplicate requests).
 * 2. Plays a premium refresh sound safely exactly once per pull.
 * 3. Maintains a standard, smooth Material refresh indicator visual.
 */
export function AppRefreshIndicator({ onRefresh, child, children }: AppRefreshIndicatorProps) {
  const control = useAppRefreshControl(onRefresh);
  const element = child ?? children;
  if (!element || !React.isValidElement(element)) return (element as any) ?? null;
  return React.cloneElement(element as React.ReactElement<any>, { refreshControl: control });
}
