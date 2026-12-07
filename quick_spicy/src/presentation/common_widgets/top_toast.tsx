import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { insertOverlay } from '../../ui/overlay';
import { h, r, sp, w } from '../../ui/screen_util';
import { AppColors, Colors, usePalette, withAlpha } from '../branding/app_colors';
import { useAppTheme } from '../branding/app_theme';

export enum TopToastType {
  success = 'success',
  error = 'error',
  warning = 'warning',
  info = 'info',
}

/**
 * TopToast displays a sleek, animated toast notification at the top of the
 * screen below the status bar. It slides down, fades in, auto-dismisses after
 * 2 seconds, and never obstructs bottom buttons.
 */
export class TopToast {
  private static currentRemove: (() => void) | null = null;
  private static currentId = 0;

  /** [duration] is in milliseconds. */
  static show(
    message: string,
    {
      type = TopToastType.success,
      duration = 2000,
      actionLabel,
      onAction,
    }: { type?: TopToastType; duration?: number; actionLabel?: string | null; onAction?: (() => void) | null } = {},
  ) {
    if (TopToast.currentRemove != null) {
      TopToast.currentRemove();
      TopToast.currentRemove = null;
    }
    const id = ++TopToast.currentId;
    const remove = insertOverlay(() => (
      <TopToastWidget
        message={message}
        type={type}
        duration={duration}
        actionLabel={actionLabel ?? undefined}
        onAction={onAction ?? undefined}
        onDismiss={() => {
          if (TopToast.currentId === id && TopToast.currentRemove != null) {
            TopToast.currentRemove();
            TopToast.currentRemove = null;
          }
        }}
      />
    ));
    TopToast.currentRemove = remove;
  }
}

function TopToastWidget({
  message,
  type,
  duration,
  onDismiss,
  actionLabel,
  onAction,
}: {
  message: string;
  type: TopToastType;
  duration: number;
  onDismiss: () => void;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const palette = usePalette();
  const isDark = theme.isDark;
  const slide = useRef(new Animated.Value(0)).current; // 0 = hidden (-1 * height), 1 = shown
  const fade = useRef(new Animated.Value(0)).current;
  const [cardHeight, setCardHeight] = useState(64);
  const mounted = useRef(true);
  const dismissing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const dismiss = () => {
    if (!mounted.current || dismissing.current) return;
    dismissing.current = true;
    if (timer.current) clearTimeout(timer.current);
    Animated.parallel([
      Animated.timing(slide, { toValue: 0, duration: 250, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      Animated.timing(fade, { toValue: 0, duration: 250, easing: Easing.in(Easing.ease), useNativeDriver: true }),
    ]).start(() => {
      if (mounted.current) onDismiss();
    });
  };
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;

  useEffect(() => {
    mounted.current = true;
    Animated.parallel([
      Animated.timing(slide, { toValue: 1, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 300, easing: Easing.out(Easing.ease), useNativeDriver: true }),
    ]).start();
    timer.current = setTimeout(() => dismissRef.current(), duration);
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 4 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderRelease: (_e, g) => {
          if (g.vy < 0) dismissRef.current();
        },
      }),
    [],
  );

  // The app's own look: a light card, in the brand teal for success and
  // info, red and amber only for errors and warnings.
  const [icon, accent] =
    type === TopToastType.success
      ? ['check_circle_rounded', AppColors.primary]
      : type === TopToastType.error
        ? ['error_rounded', '#EF4444']
        : type === TopToastType.warning
          ? ['warning_rounded', '#F59E0B']
          : ['info_rounded', AppColors.primary];
  const ink = isDark ? Colors.white : '#0F172A';

  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        top: insets.top + h(10),
        left: w(16),
        right: w(16),
        opacity: fade,
        transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [-cardHeight, 0] }) }],
      }}
    >
      <View
        {...pan.panHandlers}
        onLayout={(e) => setCardHeight(e.nativeEvent.layout.height)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: w(12),
          paddingTop: h(12),
          paddingRight: w(8),
          paddingBottom: h(12),
          backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
          borderRadius: r(16),
          borderWidth: 1,
          borderColor: withAlpha(accent, 0.35),
          shadowColor: '#000',
          shadowOpacity: 0.12,
          shadowRadius: 9,
          shadowOffset: { width: 0, height: 6 },
          elevation: 9,
        }}
      >
        <View style={{ padding: r(6), backgroundColor: withAlpha(accent, 0.12), borderRadius: 999 }}>
          <Icon name={icon} color={accent} size={sp(20)} />
        </View>
        <View style={{ width: w(12) }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: ink, fontSize: sp(13), fontWeight: '600', lineHeight: sp(13) * 1.3 }}>{message}</Text>
        </View>
        {actionLabel != null ? (
          <Pressable
            onPress={() => {
              onAction?.();
              dismiss();
            }}
            style={{ paddingHorizontal: w(10), paddingVertical: 6 }}
          >
            <Text style={{ color: accent, fontSize: sp(12), fontWeight: '900', letterSpacing: 0.4 }}>
              {actionLabel.toUpperCase()}
            </Text>
          </Pressable>
        ) : (
          <View style={{ width: w(6) }} />
        )}
      </View>
    </Animated.View>
  );
}
