/**
 * Flutter's imperative overlays, as promise-returning functions:
 *
 *   showDialog(context: c, builder: ...)            → showDialog({ builder: (close) => ... })
 *   showModalBottomSheet(context: c, builder: ...)  → showModalBottomSheet({ builder: (close) => ... })
 *   Navigator.of(ctx).pop(result)  (inside either)  → close(result)   or   useOverlayClose()(result)
 *   ScaffoldMessenger.of(c).showSnackBar(SnackBar)  → showSnackBar({ content | message, ... })
 *   Overlay.of(context).insert(entry)               → const remove = insertOverlay((remove) => <View .../>)
 *
 * Render <OverlayHost /> once at the app root (done in food_user_application.tsx).
 */
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Dimensions,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { useAppTheme } from '../presentation/branding/app_theme';

type Close = (result?: any) => void;

interface Entry {
  id: number;
  kind: 'dialog' | 'sheet' | 'overlay';
  render: (close: Close) => React.ReactNode;
  resolve: (v: any) => void;
  opts: DialogOptions & SheetOptions;
  /** Set by [useOverlayWillPop]: false keeps the entry open on back / barrier tap. */
  willPop?: () => boolean;
}

export interface DialogOptions {
  barrierDismissible?: boolean;
  barrierColor?: string;
  /** Wrap content in a centered Material-like card. Default true. Set false when the builder draws its own Dialog. */
  useDefaultContainer?: boolean;
}

export interface SheetOptions {
  isDismissible?: boolean;
  enableDrag?: boolean;
  isScrollControlled?: boolean;
  backgroundColor?: string;
  barrierColor?: string;
  /** Top corner radius of the sheet. Default 20 like Material 3; 0 for none. */
  borderRadius?: number;
  useSafeArea?: boolean;
  showDragHandle?: boolean;
}

let nextId = 1;
let entries: Entry[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());

function push<T>(kind: Entry['kind'], render: Entry['render'], opts: Entry['opts']): Promise<T | undefined> {
  return new Promise((resolve) => {
    entries = [...entries, { id: nextId++, kind, render, resolve, opts }];
    emit();
  });
}

function remove(id: number, result?: any) {
  const e = entries.find((x) => x.id === id);
  if (!e) return;
  entries = entries.filter((x) => x.id !== id);
  emit();
  e.resolve(result);
}

export function showDialog<T = any>(opts: { builder: (close: Close) => React.ReactNode } & DialogOptions) {
  return push<T>('dialog', opts.builder, opts);
}

export function showModalBottomSheet<T = any>(opts: { builder: (close: Close) => React.ReactNode } & SheetOptions) {
  return push<T>('sheet', opts.builder, opts);
}

/** Returns a function that removes the overlay. */
export function insertOverlay(builder: (remove: () => void) => React.ReactNode): () => void {
  let id = 0;
  void push('overlay', (close) => builder(() => close()), {});
  id = entries[entries.length - 1].id;
  return () => remove(id);
}

/** Pops every dialog / sheet (e.g. on logout). */
export function dismissAllOverlays() {
  [...entries].forEach((e) => remove(e.id));
}

const CloseContext = createContext<Close>(() => {});
const EntryContext = createContext<Entry | null>(null);

/**
 * Flutter `PopScope` for a sheet / dialog: [willPop] runs on Android back and
 * barrier taps; return false to stay open (e.g. to ask about unsaved changes).
 */
export function useOverlayWillPop(willPop: () => boolean) {
  const entry = useContext(EntryContext);
  const ref = useRef(willPop);
  ref.current = willPop;
  useEffect(() => {
    if (!entry) return;
    entry.willPop = () => ref.current();
    return () => {
      entry.willPop = undefined;
    };
  }, [entry]);
}

/** "Discard changes?" confirm; resolves true when the user chooses Discard. */
export async function confirmDiscardChanges(): Promise<boolean> {
  const r = await showDialog<boolean>({
    builder: (close) => (
      <View>
        <Text style={{ fontSize: 20, fontWeight: '700', color: '#1F1F1F' }}>Discard changes?</Text>
        <View style={{ height: 12 }} />
        <Text style={{ fontSize: 14, color: '#49454F' }}>You have unsaved changes. They will be lost if you exit.</Text>
        <View style={{ height: 20 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', columnGap: 8 }}>
          <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
            <Text style={{ fontSize: 14, fontWeight: '600', color: '#E64100' }}>Keep editing</Text>
          </Pressable>
          <Pressable onPress={() => close(true)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
            <Text style={{ fontSize: 14, fontWeight: '600', color: '#D32F2F' }}>Discard</Text>
          </Pressable>
        </View>
      </View>
    ),
  });
  return r === true;
}
/** Inside a dialog / sheet: `const pop = useOverlayClose(); pop(result)`. */
export function useOverlayClose(): Close {
  return useContext(CloseContext);
}

// ---------------------------------------------------------------------------
// Snackbars
// ---------------------------------------------------------------------------

export interface SnackBarOptions {
  message?: string;
  content?: React.ReactNode;
  backgroundColor?: string;
  durationMs?: number;
  action?: { label: string; onPressed: () => void; textColor?: string };
  /** SnackBarBehavior.floating (default) vs fixed. */
  floating?: boolean;
  margin?: number;
  borderRadius?: number;
}

let snack: (SnackBarOptions & { id: number }) | null = null;
const snackSubs = new Set<() => void>();
let snackTimer: ReturnType<typeof setTimeout> | undefined;

export function showSnackBar(opts: SnackBarOptions) {
  snack = { ...opts, id: nextId++ };
  snackSubs.forEach((s) => s());
  if (snackTimer) clearTimeout(snackTimer);
  snackTimer = setTimeout(hideCurrentSnackBar, opts.durationMs ?? 4000);
}

export function hideCurrentSnackBar() {
  snack = null;
  snackSubs.forEach((s) => s());
}
export const clearSnackBars = hideCurrentSnackBar;

// ---------------------------------------------------------------------------
// Host
// ---------------------------------------------------------------------------

export function OverlayHost() {
  const [, force] = useState(0);
  useEffect(() => {
    const s = () => force((n) => n + 1);
    subs.add(s);
    snackSubs.add(s);
    return () => {
      subs.delete(s);
      snackSubs.delete(s);
    };
  }, []);

  // Android back closes the top-most dismissible dialog / sheet first.
  // BackHandler calls the newest listener first, so this re-subscribes each
  // time an overlay opens or closes: otherwise a screen's own back handler
  // (the shell's tab-back, a PopScope) registered later ran instead, and back
  // on an open sheet jumped to the Orders tab leaving the sheet up.
  const openCount = entries.length;
  useEffect(() => {
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      const top = [...entries].reverse().find((e) => e.kind !== 'overlay');
      if (!top) return false;
      const dismissible = top.kind === 'dialog' ? top.opts.barrierDismissible !== false : top.opts.isDismissible !== false;
      if (dismissible && (top.willPop?.() ?? true)) remove(top.id);
      return true;
    });
    return () => h.remove();
  }, [openCount]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {entries.map((e) => (
        <EntryContext.Provider key={e.id} value={e}>
        <CloseContext.Provider value={(r) => remove(e.id, r)}>
          {e.kind === 'dialog' ? (
            <DialogFrame entry={e} />
          ) : e.kind === 'sheet' ? (
            <SheetFrame entry={e} />
          ) : (
            <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
              {e.render((r) => remove(e.id, r))}
            </View>
          )}
        </CloseContext.Provider>
        </EntryContext.Provider>
      ))}
      {snack && <SnackBarView key={snack.id} opts={snack} />}
    </View>
  );
}

function DialogFrame({ entry }: { entry: Entry }) {
  const theme = useAppTheme();
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 150, useNativeDriver: true }).start();
  }, [anim]);
  const close: Close = (r) => remove(entry.id, r);
  const useBox = entry.opts.useDefaultContainer !== false;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.center, { opacity: anim }]}>
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: entry.opts.barrierColor ?? 'rgba(0,0,0,0.54)' }]}
        onPress={() => entry.opts.barrierDismissible !== false && close()}
      />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} pointerEvents="box-none">
        <Animated.View
          style={{ transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }}
        >
          {useBox ? (
            <View
              style={{
                backgroundColor: theme.isDark ? '#2B2930' : '#FFFFFF',
                borderRadius: 28,
                marginHorizontal: 40,
                padding: 24,
                minWidth: 280,
                maxWidth: Dimensions.get('window').width - 80,
              }}
            >
              {entry.render(close)}
            </View>
          ) : (
            entry.render(close)
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </Animated.View>
  );
}

function SheetFrame({ entry }: { entry: Entry }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const H = Dimensions.get('window').height;
  const y = useRef(new Animated.Value(H)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);

  // Android shrinks the window for the keyboard (adjustResize), so a sheet
  // must fit in what is left: a tall sheet was pushed up past the status bar
  // and its search box disappeared.
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => setKeyboard(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(y, { toValue: 0, duration: 250, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 250, useNativeDriver: true }),
    ]).start();
  }, [y, fade]);

  const close: Close = (r) => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    Animated.parallel([
      Animated.timing(y, { toValue: H, duration: 200, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => remove(entry.id, r));
  };

  const o = entry.opts;
  const radius = o.borderRadius ?? 20;
  const sheetStyle: ViewStyle = {
    backgroundColor: o.backgroundColor ?? (theme.isDark ? AppSheetDark : '#FFFFFF'),
    borderTopLeftRadius: radius,
    borderTopRightRadius: radius,
    maxHeight: Math.min(
      o.isScrollControlled ? H - (o.useSafeArea ? insets.top : 0) : H * (9 / 16),
      keyboard > 0 ? H - keyboard - insets.top - 8 : Number.MAX_SAFE_INTEGER,
    ),
    paddingBottom: o.backgroundColor === 'transparent' || keyboard > 0 ? 0 : insets.bottom,
    overflow: 'hidden',
  };

  return (
    <CloseContext.Provider value={close}>
      <View style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
          <Pressable
            style={[StyleSheet.absoluteFill, { backgroundColor: o.barrierColor ?? 'rgba(0,0,0,0.54)' }]}
            onPress={() => o.isDismissible !== false && (entry.willPop?.() ?? true) && close()}
          />
        </Animated.View>
        {/* Android already resizes the window for the keyboard (adjustResize);
            a second 'height' adjustment here made sheets jump up and down in a
            loop on Samsung keyboards. iOS has no resize, so it pads. */}
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheetWrap}
          pointerEvents="box-none"
        >
          <Animated.View style={[sheetStyle, { transform: [{ translateY: y }] }]}>
            {o.showDragHandle && (
              <View style={styles.handleWrap}>
                <View style={[styles.handle, { backgroundColor: theme.isDark ? '#555' : '#CCC' }]} />
              </View>
            )}
            {entry.render(close)}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </CloseContext.Provider>
  );
}

const AppSheetDark = '#1B1B1B';

function SnackBarView({ opts }: { opts: SnackBarOptions }) {
  const insets = useSafeAreaInsets();
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 200, useNativeDriver: true }).start();
  }, [anim]);
  const floating = opts.floating !== false;
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.snackWrap,
        {
          // Top of the screen (QA): a bottom toast hid behind keyboards and the nav bar.
          top: insets.top + (floating ? (opts.margin ?? 16) : 0),
          left: floating ? (opts.margin ?? 16) : 0,
          right: floating ? (opts.margin ?? 16) : 0,
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-40, 0] }) }],
        },
      ]}
    >
      <View
        style={[
          styles.snack,
          { backgroundColor: opts.backgroundColor ?? '#323232', borderRadius: floating ? (opts.borderRadius ?? 8) : 0 },
        ]}
      >
        <View style={{ flex: 1 }}>
          {opts.content ?? <Text style={{ color: '#FFFFFF', fontSize: 14 }}>{opts.message}</Text>}
        </View>
        {opts.action && (
          <Pressable
            onPress={() => {
              opts.action!.onPressed();
              hideCurrentSnackBar();
            }}
            style={{ marginLeft: 12 }}
          >
            <Text style={{ color: opts.action.textColor ?? '#E64100', fontWeight: '600' }}>{opts.action.label}</Text>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  handleWrap: { alignItems: 'center', paddingVertical: 10 },
  handle: { width: 32, height: 4, borderRadius: 2 },
  snackWrap: { position: 'absolute' },
  snack: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
});
