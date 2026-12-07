import React, { useEffect, useReducer, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  View,
  type TextInput as RNTextInput,
} from 'react-native';
import { Text, TextInput } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { h, r, sp, w } from '../../ui/screen_util';
import { Haptics } from '../../core/utils/haptics';
import { AppColors, Colors, usePalette, withAlpha } from '../branding/app_colors';
import { useAppTheme } from '../branding/app_theme';

// ---------------------------------------------------------------------------
// Flutter TextEditingController / FocusNode equivalents, so screens can hold
// the field's text and focus outside the widget like the Dart code does.
// ---------------------------------------------------------------------------

export class TextEditingController {
  private _text: string;
  private listeners = new Set<() => void>();

  constructor({ text = '' }: { text?: string } = {}) {
    this._text = text;
  }

  get text(): string {
    return this._text;
  }

  set text(v: string) {
    if (v === this._text) return;
    this._text = v;
    this.notify();
  }

  clear() {
    this.text = '';
  }

  addListener(l: () => void) {
    this.listeners.add(l);
  }

  removeListener(l: () => void) {
    this.listeners.delete(l);
  }

  dispose() {
    this.listeners.clear();
  }

  private notify() {
    for (const l of [...this.listeners]) l();
  }
}

/** A controller that lives as long as the component (`late final _c = TextEditingController()`). */
export function useTextEditingController(text = ''): TextEditingController {
  const ref = useRef<TextEditingController | null>(null);
  if (ref.current == null) ref.current = new TextEditingController({ text });
  useEffect(() => () => ref.current?.dispose(), []);
  return ref.current;
}

/** Rebuilds the calling component whenever [controller]'s text changes. */
export function useControllerText(controller: TextEditingController): string {
  const [, force] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    controller.addListener(force);
    return () => controller.removeListener(force);
  }, [controller]);
  return controller.text;
}

export class FocusNode {
  /** Attached by the TextInput that owns this node. */
  input: RNTextInput | null = null;
  private _hasFocus = false;
  private listeners = new Set<() => void>();

  get hasFocus() {
    return this._hasFocus;
  }

  requestFocus() {
    this.input?.focus();
  }

  unfocus() {
    this.input?.blur();
  }

  /** Called by the owning input. */
  _setFocus(v: boolean) {
    if (v === this._hasFocus) return;
    this._hasFocus = v;
    for (const l of [...this.listeners]) l();
  }

  addListener(l: () => void) {
    this.listeners.add(l);
  }

  removeListener(l: () => void) {
    this.listeners.delete(l);
  }

  dispose() {
    this.listeners.clear();
    this.input = null;
  }
}

export function useFocusNode(): FocusNode {
  const ref = useRef<FocusNode | null>(null);
  if (ref.current == null) ref.current = new FocusNode();
  return ref.current;
}

// ---------------------------------------------------------------------------

export interface SearchBarWidgetProps {
  /**
   * Optional. When null the widget owns an internal controller; when
   * supplied, the caller owns it.
   */
  controller?: TextEditingController;
  /** Renders as a button rather than an input. [onTap] is then the only way to interact with it. */
  readOnly?: boolean;
  onTap?: () => void;
  onMicTap?: () => void;
  onScanTap?: () => void;
  onChanged?: (value: string) => void;
  onSubmitted?: (value: string) => void;
  /** Keywords cycled through in the animated hint. Fewer than two entries disables rotation. */
  categories?: string[];
  /** Milliseconds between hint rotations. */
  rotateInterval?: number;
  showMic?: boolean;
  showScanner?: boolean;
  autofocus?: boolean;
  /** Optional, like [controller]: lets the caller focus the field itself. */
  focusNode?: FocusNode;
  /** Bar height in design units (default 48). */
  height?: number;
}

const TRANSITION = 500;
const SLIDE = 1.2; // off-screen distance, in multiples of line height

/**
 * Pill-shaped search bar with a vertically rotating hint.
 *
 * Two modes:
 *  * `readOnly: true`  — the whole bar is a button (Home/Category).
 *  * `readOnly: false` — a live input (the search screen itself).
 *
 * While the field is empty the hint cycles through [categories] every
 * [rotateInterval], rendered as `Search "<item>"`. Rotation stops as soon as
 * the user types, and resumes when the field is cleared.
 */
export function SearchBarWidget({
  controller,
  readOnly = false,
  onTap,
  onMicTap,
  onScanTap,
  onChanged,
  onSubmitted,
  categories = [],
  rotateInterval = 3000,
  showMic = true,
  showScanner = true,
  autofocus = false,
  focusNode,
  height = 48,
}: SearchBarWidgetProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const isDark = theme.isDark;

  const internalController = useTextEditingController();
  const ctrl = controller ?? internalController;
  const internalFocus = useFocusNode();
  const focus = focusNode ?? internalFocus;

  const text = useControllerText(ctrl);
  const hasText = text.length > 0;
  const canRotate = categories.length > 1 && !hasText;

  const [index, setIndex] = useState(0);
  const [isPressed, setIsPressed] = useState(false);
  const [isFocused, setIsFocused] = useState(focus.hasFocus);

  useEffect(() => {
    const l = () => setIsFocused(focus.hasFocus);
    focus.addListener(l);
    return () => focus.removeListener(l);
  }, [focus]);

  // The category list is usually fetched, so it arrives after first build.
  useEffect(() => {
    setIndex((i) => (i >= categories.length ? 0 : i));
    if (!canRotate) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % categories.length), rotateInterval);
    return () => clearInterval(t);
  }, [canRotate, categories.length, rotateInterval]);

  const clear = () => {
    Haptics.light();
    ctrl.clear();
    onChanged?.('');
  };

  const isHighlighted = isPressed || isFocused;

  // AnimatedScale / AnimatedContainer (220ms easeOutCubic) and the icon's
  // AnimatedScale (200ms).
  const hl = useRef(new Animated.Value(isHighlighted ? 1 : 0)).current;
  const iconHl = useRef(new Animated.Value(isHighlighted ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(hl, {
      toValue: isHighlighted ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    Animated.timing(iconHl, {
      toValue: isHighlighted ? 1 : 0,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [isHighlighted, hl, iconHl]);

  const inputRef = useRef<RNTextInput | null>(null);

  const hint = <AnimatedHint categories={categories} index={index} />;

  const field = readOnly ? (
    hint
  ) : (
    <View style={{ justifyContent: 'center', height: '100%' }}>
      {!hasText && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center' }}>
          {hint}
        </View>
      )}
      <TextInput
        ref={(el) => {
          inputRef.current = el;
          focus.input = el;
        }}
        value={text}
        autoFocus={autofocus}
        onChangeText={(v) => {
          ctrl.text = v;
          onChanged?.(v);
        }}
        onSubmitEditing={(e) => onSubmitted?.(e.nativeEvent.text)}
        onFocus={() => focus._setFocus(true)}
        onBlur={() => focus._setFocus(false)}
        returnKeyType="search"
        cursorColor={AppColors.primary}
        selectionColor={AppColors.primary}
        underlineColorAndroid="transparent"
        style={{
          fontSize: sp(14),
          fontWeight: '600',
          color: isDark ? Colors.white : palette.fg('#0F172A'),
          padding: 0,
          margin: 0,
          backgroundColor: 'transparent',
        }}
      />
    </View>
  );

  const barContent = (
    <View
      style={{
        height: h(height),
        paddingHorizontal: w(14),
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
        borderRadius: r(24),
        borderWidth: isHighlighted ? 1.8 : 1.2,
        borderColor: isHighlighted
          ? AppColors.primary
          : isDark
            ? Colors.white24
            : withAlpha(AppColors.primary, 0.35),
        shadowColor: isHighlighted ? AppColors.primary : '#000',
        shadowOpacity: isHighlighted ? (isDark ? 0.35 : 0.22) : 0.06,
        shadowRadius: isHighlighted ? 8 : 5,
        shadowOffset: { width: 0, height: isHighlighted ? 4 : 3 },
        elevation: isHighlighted ? 8 : 5,
      }}
    >
      <Animated.View style={{ transform: [{ scale: iconHl.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] }}>
        <Icon name="search_rounded" size={sp(22)} color={isHighlighted ? AppColors.primary : palette.fg('#64748B')} />
      </Animated.View>
      <View style={{ width: w(10) }} />
      <View style={{ flex: 1, height: '100%', justifyContent: 'center' }}>{field}</View>
      {hasText && <BarIconButton icon="close_rounded" color="#94A3B8" onTap={clear} tooltip="Clear" />}
      {(showMic || showScanner) && (
        <>
          <View style={{ width: w(6) }} />
          <View style={{ width: 1, height: h(20), backgroundColor: isDark ? Colors.white24 : palette.bg('#E2E8F0') }} />
          <View style={{ width: w(6) }} />
        </>
      )}
      {showMic && <BarIconButton icon="mic_none_rounded" color={AppColors.primary} onTap={onMicTap} tooltip="Voice search" />}
      {showScanner && (
        <BarIconButton icon="qr_code_scanner_rounded" color={AppColors.primary} onTap={onScanTap} tooltip="Scan" />
      )}
    </View>
  );

  return (
    <Pressable
      onPressIn={() => setIsPressed(true)}
      onPressOut={() => setIsPressed(false)}
      onPress={() => {
        Haptics.light();
        if (readOnly) onTap?.();
        else focus.requestFocus();
      }}
    >
      <Animated.View
        style={{
          transform: [
            { translateY: hl.interpolate({ inputRange: [0, 1], outputRange: [0, -2] }) },
            { scale: hl.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] }) },
          ],
        }}
      >
        {barContent}
      </Animated.View>
    </Pressable>
  );
}

/**
 * Vertically rotating `Search "<item>"` hint. The incoming text travels
 * bottom → centre and the outgoing one centre → top, both upward.
 */
function AnimatedHint({ categories, index }: { categories: string[]; index: number }) {
  const palette = usePalette();
  const text =
    categories.length === 0
      ? 'Search for dishes and restaurants'
      : `Search "${categories[index % categories.length]}"`;

  const [current, setCurrent] = useState(text);
  const [previous, setPrevious] = useState<string | null>(null);
  const inAnim = useRef(new Animated.Value(1)).current;
  const outAnim = useRef(new Animated.Value(0)).current;
  const [lineH, setLineH] = useState(sp(14) * 1.5);

  useEffect(() => {
    if (text === current) return;
    setPrevious(current);
    setCurrent(text);
    inAnim.setValue(0);
    outAnim.setValue(1);
    Animated.parallel([
      Animated.timing(inAnim, { toValue: 1, duration: TRANSITION, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      // The outgoing child plays the same animation in reverse with easeInCubic.
      Animated.timing(outAnim, { toValue: 0, duration: TRANSITION, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (finished) setPrevious(null);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const style = { fontSize: sp(14), fontWeight: '500' as const, color: palette.fg('#94A3B8') };

  return (
    <View style={{ overflow: 'hidden', justifyContent: 'center' }} onLayout={(e) => setLineH(e.nativeEvent.layout.height)}>
      {previous != null && (
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            opacity: outAnim,
            transform: [{ translateY: outAnim.interpolate({ inputRange: [0, 1], outputRange: [-SLIDE * lineH, 0] }) }],
          }}
        >
          <Text numberOfLines={1} style={style}>
            {previous}
          </Text>
        </Animated.View>
      )}
      <Animated.View
        style={{
          opacity: inAnim,
          transform: [{ translateY: inAnim.interpolate({ inputRange: [0, 1], outputRange: [SLIDE * lineH, 0] }) }],
        }}
      >
        <Text numberOfLines={1} style={style}>
          {current}
        </Text>
      </Animated.View>
    </View>
  );
}

/** Tap target for the trailing icons, sized to stay reachable inside a 48px bar. */
function BarIconButton({
  icon,
  color,
  onTap,
  tooltip,
}: {
  icon: string;
  color: string;
  onTap?: () => void;
  tooltip: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tooltip}
      disabled={onTap == null}
      hitSlop={4}
      onPress={() => {
        Haptics.light();
        onTap?.();
      }}
      style={{ paddingHorizontal: w(6), paddingVertical: h(4) }}
    >
      <Icon name={icon} size={sp(22)} color={color} />
    </Pressable>
  );
}
