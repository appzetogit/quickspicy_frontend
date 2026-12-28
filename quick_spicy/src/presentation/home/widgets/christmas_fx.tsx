/**
 * The Christmas theme's decorations (admin → Power Scanning → User App Theme):
 * snow falling over the home header, twinkling gold lights, a swinging bell,
 * holly in the corners, and a cap of snow on the search bar.
 *
 * Everything animates on the native thread and ignores touches.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View, useWindowDimensions, type ColorValue } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { LinearGradient as Fade } from 'expo-linear-gradient';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Stop } from 'react-native-svg';
import { Audio } from 'expo-av';

let bellRung = false;

/**
 * Rings the bell once per app launch: seconds 3 to 8 of the sound. Only called
 * while the admin has the Christmas theme on.
 */
export async function ringBellOnce() {
  if (bellRung) return;
  bellRung = true;
  try {
    const { sound } = await Audio.Sound.createAsync(require('../../../../assets/audio/bell.mp3'), {
      shouldPlay: true,
      positionMillis: 3000,
    });
    setTimeout(() => void sound.stopAsync().then(() => sound.unloadAsync()).catch(() => undefined), 5000);
  } catch {
    // No sound is fine: the theme still shows.
  }
}

/**
 * Android 15+ leaves the strip behind the navigation bar to the window, which
 * is white: the splash paints it in `colour` so it reaches the bottom of the
 * screen, and the window's own colour comes back when it closes.
 */
export function useSplashNavBar(colour: string) {
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let before: ColorValue | null = null;
    let closed = false;
    void (async () => {
      try {
        before = await SystemUI.getBackgroundColorAsync();
        if (!closed) await SystemUI.setBackgroundColorAsync(colour);
      } catch {
        // Only looks: the splash still shows.
      }
    })();
    return () => {
      closed = true;
      void SystemUI.setBackgroundColorAsync(before ?? '#FFFFFF').catch(() => undefined);
    };
  }, [colour]);
}

/** One value looping 0 → 1 for ever, starting after `delay`. */
export function useLoop(duration: number, delay: number, pingPong = false) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const step = (to: number) =>
      Animated.timing(v, { toValue: to, duration, easing: pingPong ? Easing.inOut(Easing.sin) : Easing.linear, useNativeDriver: true });
    const anim = Animated.loop(pingPong ? Animated.sequence([step(1), step(0)]) : Animated.sequence([step(1), Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true })]));
    const t = setTimeout(() => anim.start(), delay);
    return () => {
      clearTimeout(t);
      anim.stop();
    };
  }, [v, duration, delay, pingPong]);
  return v;
}

/** A fixed pseudo-random sequence, so flakes keep their places between renders. */
export const rand = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function Flake({ i, width, height }: { i: number; width: number; height: number }) {
  const duration = 6000 + rand(i, 1) * 6000;
  const v = useLoop(duration, rand(i, 2) * duration);
  const size = 9 + rand(i, 3) * 13;
  const sway = 8 + rand(i, 4) * 14;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: rand(i, 5) * (width - size),
        top: -size,
        opacity: 0.55 + rand(i, 6) * 0.45,
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, height + size] }) },
          { translateX: v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, sway, 0, -sway, 0] }) },
          { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${rand(i, 7) > 0.5 ? 180 : -180}deg`] }) },
        ],
      }}
    >
      {/* Drawn, not the ❄ character: Android shows that as a blue emoji. */}
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path
          d="M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5M4 10.2l3.4.9-.9 3.4M20 13.8l-3.4-.9.9-3.4M4 13.8l3.4-.9-.9-3.4M20 10.2l-3.4.9.9 3.4"
          stroke="#FFFFFF"
          strokeWidth={2}
          strokeLinecap="round"
          fill="none"
        />
      </Svg>
    </Animated.View>
  );
}

function Light({ i, width, height }: { i: number; width: number; height: number }) {
  const v = useLoop(900 + rand(i, 8) * 1400, rand(i, 9) * 1500, true);
  const size = 3 + rand(i, 10) * 4;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: rand(i, 11) * width,
        top: rand(i, 12) * height * 0.8,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#FFE08A',
        shadowColor: '#FFC940',
        shadowOpacity: 1,
        shadowRadius: 6,
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] }),
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.3] }) }],
      }}
    />
  );
}

/** A gold bell with a red bow, swinging from its top. */
function Bell({ size }: { size: number }) {
  const v = useLoop(1100, 0, true);
  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        transformOrigin: 'top',
        transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-16deg', '16deg'] }) }],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFE9A3" />
            <Stop offset="0.5" stopColor="#F2B93B" />
            <Stop offset="1" stopColor="#C98A12" />
          </LinearGradient>
        </Defs>
        <Path d="M50 4 C42 4 36 10 30 16 L50 22 L70 16 C64 10 58 4 50 4 Z" fill="#D62839" />
        <Path d="M50 18 C30 18 26 38 25 56 C24 68 18 74 12 80 L88 80 C82 74 76 68 75 56 C74 38 70 18 50 18 Z" fill="url(#gold)" />
        <Path d="M10 80 L90 80 L90 86 L10 86 Z" fill="#C98A12" />
        <Circle cx="50" cy="91" r="7" fill="#C98A12" />
        <Path d="M36 30 C32 40 31 50 31 60" stroke="#FFF3C4" strokeWidth="4" strokeLinecap="round" fill="none" opacity={0.7} />
      </Svg>
    </Animated.View>
  );
}

/** Two holly leaves and three berries; `flip` mirrors it for the right side. */
function Holly({ size, flip }: { size: number; flip?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" style={flip ? { transform: [{ scaleX: -1 }] } : undefined}>
      <Path d="M50 55 C38 40 20 38 4 44 C12 48 10 54 16 58 C10 62 14 68 8 72 C24 76 42 70 50 55 Z" fill="#1F7A3A" />
      <Path d="M50 55 C52 38 64 22 82 14 C80 23 86 26 84 33 C91 33 92 40 98 42 C86 54 66 60 50 55 Z" fill="#2E9A4E" />
      <Path d="M50 55 C38 50 24 52 12 60" stroke="#145A2A" strokeWidth="2" fill="none" />
      <Path d="M50 55 C62 44 74 36 88 30" stroke="#1B6E36" strokeWidth="2" fill="none" />
      <Circle cx="48" cy="60" r="8" fill="#D62839" />
      <Circle cx="60" cy="64" r="7" fill="#B3122E" />
      <Circle cx="44" cy="71" r="6.5" fill="#E53950" />
      <Circle cx="46" cy="57" r="2.5" fill="#FFFFFF" opacity={0.6} />
    </Svg>
  );
}

/**
 * Covers the home header: snow and lights over the whole of it, the bell
 * hanging at `bell` (its top-centre point, from the header's top and right
 * edges), holly low in both corners. `bottomInset` keeps the holly clear of
 * the search bar that overlaps the header's bottom edge.
 */
export function ChristmasHeaderFx({
  width,
  height,
  bell,
  bottomInset,
}: {
  width: number;
  height: number;
  bell: { top: number; centreFromRight: number; size: number };
  bottomInset: number;
}) {
  const flakes = useMemo(() => Array.from({ length: 16 }, (_, i) => i), []);
  const lights = useMemo(() => Array.from({ length: 12 }, (_, i) => i), []);
  if (width <= 0 || height <= 0) return null;
  const holly = Math.round(width * 0.17);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {lights.map((i) => (
        <Light key={`l${i}`} i={i} width={width} height={height} />
      ))}
      {flakes.map((i) => (
        <Flake key={`f${i}`} i={i} width={width} height={height} />
      ))}
      <View style={{ position: 'absolute', top: bell.top, right: bell.centreFromRight - bell.size / 2 }}>
        <Bell size={bell.size} />
      </View>
      <View style={{ position: 'absolute', left: -holly * 0.12, bottom: bottomInset }}>
        <Holly size={holly} />
      </View>
      <View style={{ position: 'absolute', right: -holly * 0.12, bottom: bottomInset }}>
        <Holly size={holly} flip />
      </View>
    </View>
  );
}

/** Snow resting on the top edge of a box. Put it inside the box (which must not clip). */
export function SnowCap({ inset = 4, height = 11 }: { inset?: number; height?: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: -height * 0.55, left: inset, right: inset, height }}>
      <Svg width="100%" height="100%" viewBox="0 0 100 10" preserveAspectRatio="none">
        <Path
          d="M0 10 L0 6 Q4 1 9 5 Q14 1 20 5 Q26 0 33 5 Q39 2 45 6 Q52 0 59 5 Q65 1 71 5 Q78 0 85 5 Q92 1 100 6 L100 10 Z"
          fill="#FFFFFF"
        />
      </Svg>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Christmas splash
// ---------------------------------------------------------------------------

/** Wrapping paper: front, side (shade), top (light); ribbon and its shade. */
const WRAPS: [string, string, string, string, string][] = [
  ['#C8202F', '#8F1320', '#E04A57', '#E8BD5C', '#B98A2E'],
  ['#1F6B3A', '#124526', '#2F8A50', '#E8BD5C', '#B98A2E'],
  ['#EAD6A6', '#C3A86F', '#F5E8C8', '#C8202F', '#8F1320'],
  ['#C8202F', '#8F1320', '#E04A57', '#F5ECD6', '#CBBE9F'],
  ['#DCE0E6', '#A9AFB8', '#F1F3F6', '#C9962B', '#9A7020'],
  ['#1F6B3A', '#124526', '#2F8A50', '#C8202F', '#8F1320'],
];

// A box seen from the front-right and a little above, on a 100x100 canvas.
// Top face P(u, v): u across the front, v back into the box.
const P = (u: number, v: number) => [8 + 56 * u + 28 * v, 40 - 14 * v] as const;
// The lid's top, a little wider than the box so its lip overhangs.
const L = (u: number, v: number) => [6 + 60 * u + 28 * v, 40 - 14 * v] as const;
// Right side Q(v, h): v back into the box, h down from the top edge.
const Q = (v: number, h: number) => [64 + 28 * v, 40 - 14 * v + 56 * h] as const;
const poly = (...pts: (readonly [number, number])[]) => `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L')} Z`;
const shift = (pts: (readonly [number, number])[], dy: number) => pts.map(([x, y]) => [x, y + dy] as const);

const BAND = [0.43, 0.57] as const;

/** The bow: two loops, two tails and a knot, sitting at the top's centre. */
function Bow({ ribbon, shade, dy = 0 }: { ribbon: string; shade: string; dy?: number }) {
  const [cx, cy0] = L(0.5, 0.5);
  const cy = cy0 + dy;
  return (
    <>
      <Path d={`M${cx} ${cy} C${cx - 6} ${cy + 6} ${cx - 10} ${cy + 12} ${cx - 8} ${cy + 18} L${cx - 3} ${cy + 14} Z`} fill={shade} />
      <Path d={`M${cx} ${cy} C${cx + 6} ${cy + 6} ${cx + 10} ${cy + 12} ${cx + 9} ${cy + 18} L${cx + 4} ${cy + 14} Z`} fill={shade} />
      <Path d={`M${cx} ${cy} C${cx - 10} ${cy - 22} ${cx - 30} ${cy - 14} ${cx - 20} ${cy - 2} C${cx - 14} ${cy + 4} ${cx - 6} ${cy + 2} ${cx} ${cy} Z`} fill={ribbon} />
      <Path d={`M${cx} ${cy} C${cx + 10} ${cy - 22} ${cx + 30} ${cy - 14} ${cx + 20} ${cy - 2} C${cx + 14} ${cy + 4} ${cx + 6} ${cy + 2} ${cx} ${cy} Z`} fill={ribbon} />
      <Path d={`M${cx - 2} ${cy - 2} C${cx - 9} ${cy - 13} ${cx - 20} ${cy - 11} ${cx - 17} ${cy - 4}`} stroke={shade} strokeWidth={1.6} fill="none" />
      <Path d={`M${cx + 2} ${cy - 2} C${cx + 9} ${cy - 13} ${cx + 20} ${cy - 11} ${cx + 17} ${cy - 4}`} stroke={shade} strokeWidth={1.6} fill="none" />
      <Ellipse cx={cx} cy={cy} rx={4.5} ry={3.8} fill={ribbon} />
      <Ellipse cx={cx - 1.2} cy={cy - 1.2} rx={1.8} ry={1.3} fill="#FFFFFF" opacity={0.55} />
    </>
  );
}

/** The top face with its crossed ribbon, raised by `dy` (for a lifted lid). */
function TopFace({ wrap, dy = 0 }: { wrap: number; dy?: number }) {
  const [, , top, ribbon] = WRAPS[wrap % WRAPS.length];
  return (
    <>
      <Path d={poly(...shift([L(0, 0), L(1, 0), L(1, 1), L(0, 1)], dy))} fill={top} />
      <Path d={poly(...shift([L(BAND[0], 0), L(BAND[1], 0), L(BAND[1], 1), L(BAND[0], 1)], dy))} fill={ribbon} />
      <Path d={poly(...shift([L(0, 0.4), L(1, 0.4), L(1, 0.6), L(0, 0.6)], dy))} fill={ribbon} />
    </>
  );
}

/**
 * A wrapped present in 3D: lit front, shaded side, light top, ribbon round all
 * three and a bow. `open` draws it with the lid off and the inside showing.
 */
function Present({ size, wrap, open }: { size: number; wrap: number; id?: string; open?: boolean }) {
  const [front, side, , ribbon, shade] = WRAPS[wrap % WRAPS.length];
  const fx0 = P(BAND[0], 0)[0];
  const fx1 = P(BAND[1], 0)[0];
  return (
    <Svg width={size} height={size} viewBox="0 -8 100 108">
      {/* Body */}
      <Path d={poly(P(0, 0), P(1, 0), Q(0, 1), [8, 96])} fill={front} />
      <Path d={poly(Q(0, 0), Q(1, 0), Q(1, 1), Q(0, 1))} fill={side} />
      {/* A soft sheen down the front, and a dark line where front meets side. */}
      <Path d={poly([12, 40], [22, 40], [22, 96], [12, 96])} fill="#FFFFFF" opacity={0.12} />
      <Path d={poly(Q(0, 0), [65.2, 40], [65.2, 96], Q(0, 1))} fill="#000000" opacity={0.15} />
      {/* Ribbon down the front and the side. */}
      <Path d={poly([fx0, 40], [fx1, 40], [fx1, 96], [fx0, 96])} fill={ribbon} />
      <Path d={poly(Q(0.4, 0), Q(0.6, 0), Q(0.6, 1), Q(0.4, 1))} fill={shade} />
      {open ? (
        // The inside: the far walls in shadow, and gold light at the rim.
        <>
          <Path d={poly(P(0, 0), P(1, 0), P(1, 1), P(0, 1))} fill={side} />
          <Path d={poly(P(0, 1), P(1, 1), [92, 40], [36, 40])} fill="#000000" opacity={0.35} />
          <Path d={poly(P(0, 0), P(1, 0), P(1, 1), P(0, 1))} fill="#FFD873" opacity={0.35} />
        </>
      ) : (
        <>
          {/* The lid's lip: a slightly wider band at the top of the box. */}
          <Path d={poly([6, 40], [66, 40], [66, 50], [6, 50])} fill={front} />
          <Path d={poly([66, 40], [94, 26], [94, 36], [66, 50])} fill={side} />
          <Path d={poly([6, 48.5], [66, 48.5], [94, 34.5], [94, 36], [66, 50], [6, 50])} fill="#000000" opacity={0.16} />
          <Path d={poly([fx0, 40], [fx1, 40], [fx1, 50], [fx0, 50])} fill={ribbon} />
          <TopFace wrap={wrap} />
          <Bow ribbon={ribbon} shade={shade} />
        </>
      )}
    </Svg>
  );
}

/** The big present's lid, on the same canvas as [Present], for when it flies off. */
function Lid({ size }: { size: number }) {
  const [front, side, , ribbon, shade] = WRAPS[0];
  const fx0 = P(BAND[0], 0)[0];
  const fx1 = P(BAND[1], 0)[0];
  return (
    <Svg width={size} height={size} viewBox="0 -8 100 108">
      <Path d={poly([6, 40], [66, 40], [66, 50], [6, 50])} fill={front} />
      <Path d={poly([66, 40], [94, 26], [94, 36], [66, 50])} fill={side} />
      <Path d={poly([fx0, 40], [fx1, 40], [fx1, 50], [fx0, 50])} fill={ribbon} />
      <TopFace wrap={0} />
      <Bow ribbon={ribbon} shade={shade} />
    </Svg>
  );
}

/** A gold line-drawn Christmas tree with a star. */
function GoldTree({ size }: { size: number }) {
  return (
    <Svg width={size} height={size * 1.1} viewBox="0 0 100 110">
      <Path d="M50 4 L53 12 L62 12 L55 17 L58 26 L50 20 L42 26 L45 17 L38 12 L47 12 Z" fill="#D4A645" />
      <Path
        d="M50 28 L32 52 H42 L24 76 H38 L16 100 H84 L62 76 H76 L58 52 H68 Z"
        stroke="#C9962B"
        strokeWidth={3.5}
        strokeLinejoin="round"
        fill="none"
      />
      <Path d="M38 60 C48 66 58 62 64 56 M30 86 C46 92 62 88 72 80" stroke="#C9962B" strokeWidth={2.5} fill="none" strokeLinecap="round" />
      <Circle cx="46" cy="46" r="3" fill="#C21F32" />
      <Circle cx="58" cy="70" r="3" fill="#C21F32" />
      <Circle cx="40" cy="80" r="3" fill="#C9962B" />
      <Circle cx="62" cy="92" r="3" fill="#C21F32" />
      <Path d="M44 100 H56 V108 H44 Z" fill="#C9962B" />
    </Svg>
  );
}

/** Where each present of the pile comes to rest, bottom row first. */
function pileSlots(width: number, height: number) {
  const slots: { x: number; y: number; size: number; delay: number }[] = [];
  const rows = [7, 6, 6, 5];
  let base = height;
  rows.forEach((count, row) => {
    const size = width / (count - 1.6);
    const step = width / count;
    for (let c = 0; c < count; c++) {
      const i = slots.length;
      const s = size * (0.85 + rand(i, 31) * 0.25);
      slots.push({
        x: c * step + (step - s) / 2 + (rand(i, 32) - 0.5) * step * 0.35 + (row % 2) * step * 0.2,
        y: base - s * (0.92 + rand(i, 33) * 0.1),
        size: s,
        delay: row * 420 + rand(i, 34) * 500,
      });
    }
    base -= size * 0.62;
  });
  return slots;
}

function PileGift({ slot, i }: { slot: { x: number; y: number; size: number; delay: number }; i: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.timing(v, { toValue: 1, duration: 1150, delay: slot.delay, easing: Easing.bounce, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [v, slot.delay]);
  const tilt = (rand(i, 35) - 0.5) * 24;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: slot.x,
        top: 0,
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-slot.size * 1.5, slot.y] }) },
          { rotate: v.interpolate({ inputRange: [0, 1], outputRange: [`${tilt * 4}deg`, `${tilt}deg`] }) },
        ],
      }}
    >
      <Present size={slot.size} wrap={i} />
    </Animated.View>
  );
}

/** A gold fleck of confetti that twinkles where it is. */
function Sparkle({ i, width, height }: { i: number; width: number; height: number }) {
  const v = useLoop(700 + rand(i, 41) * 900, rand(i, 42) * 1200, true);
  const size = 3 + rand(i, 43) * 5;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: rand(i, 44) * width,
        top: rand(i, 45) * height * 0.55,
        width: size,
        height: size,
        borderRadius: rand(i, 46) > 0.5 ? size / 2 : 1,
        backgroundColor: rand(i, 47) > 0.3 ? '#D4A645' : '#F2D58A',
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] }),
        transform: [{ rotate: `${rand(i, 48) * 90}deg` }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.2] }) }],
      }}
    />
  );
}

/** How long the Christmas splash runs before the app moves on. */
const SPLASH_MS = 5400;

/**
 * The Christmas splash, drawn: presents tumble down and pile up, then a big
 * red present drops in, its lid flies off in a burst of gold light, and a gold
 * tree with "Merry Christmas" rises out of it. `onDone` at the end, or on tap.
 */
export function ChristmasSplash({ onDone }: { onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const finish = useRef(onDone);
  finish.current = onDone;
  const finished = useRef(false);
  const done = useRef(() => {
    if (finished.current) return;
    finished.current = true;
    finish.current();
  });
  const slots = useMemo(() => pileSlots(width, height), [width, height]);
  useSplashNavBar('#ECE6DC');
  // The bell rings with the splash.
  useEffect(() => {
    void ringBellOnce();
  }, []);
  const sparkles = useMemo(() => Array.from({ length: 26 }, (_, i) => i), []);

  const drop = useRef(new Animated.Value(0)).current; // big present falls in
  const pop = useRef(new Animated.Value(0)).current; // lid off, glow
  const rise = useRef(new Animated.Value(0)).current; // tree and words
  useEffect(() => {
    const anim = Animated.sequence([
      Animated.delay(2300),
      Animated.spring(drop, { toValue: 1, friction: 5, tension: 45, useNativeDriver: true }),
      Animated.timing(pop, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(rise, { toValue: 1, friction: 6, tension: 50, useNativeDriver: true }),
    ]);
    anim.start();
    const t = setTimeout(() => done.current(), SPLASH_MS);
    return () => {
      anim.stop();
      clearTimeout(t);
    };
  }, [drop, pop, rise]);

  const big = Math.round(width * 0.44);
  // Sits on top of the pile, as if it landed there.
  const bigTop = Math.min(...slots.map((sl) => sl.y)) - big * 0.72;
  return (
    <Pressable onPress={() => done.current()} style={StyleSheet.absoluteFill}>
      <Fade colors={['#FFFFFF', '#F3EFE8', '#ECE6DC']} style={StyleSheet.absoluteFill} />
      {sparkles.map((i) => (
        <Sparkle key={i} i={i} width={width} height={height} />
      ))}

      {/* Light from inside the opened present. */}
      <Animated.View
        style={{
          position: 'absolute',
          left: width / 2 - big,
          top: bigTop - big * 0.7,
          width: big * 2,
          height: big * 2,
          opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [0, 0.9] }),
          transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }],
        }}
      >
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id="glow" x1="0.5" y1="1" x2="0.5" y2="0">
              <Stop offset="0" stopColor="#FFD873" stopOpacity={0.9} />
              <Stop offset="1" stopColor="#FFF3C4" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d="M38 62 L10 0 H90 L62 62 Z" fill="url(#glow)" />
          <Ellipse cx="50" cy="62" rx="18" ry="6" fill="#FFE29A" opacity={0.9} />
        </Svg>
      </Animated.View>

      {/* Gold tree and greeting, rising out of the present. */}
      <Animated.View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: height * 0.13,
          alignItems: 'center',
          opacity: rise,
          transform: [
            { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [bigTop - height * 0.13, 0] }) },
            { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) },
          ],
        }}
      >
        <GoldTree size={width * 0.36} />
        <Animated.Text style={[styles.words, { fontSize: width * 0.105 }]}>Merry</Animated.Text>
        <Animated.Text style={[styles.words, { fontSize: width * 0.105, marginTop: -width * 0.03 }]}>Christmas</Animated.Text>
      </Animated.View>

      {slots.map((slot, i) => (
        <PileGift key={i} slot={slot} i={i} />
      ))}

      {/* The big present: drops in, then its lid flies off. */}
      <Animated.View
        style={{
          position: 'absolute',
          left: width / 2 - big / 2,
          top: 0,
          transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-big * 1.3, bigTop] }) }],
        }}
      >
        <Present size={big} wrap={0} open />
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            opacity: pop.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [big * 0.0, -big * 0.9] }) },
              { translateX: pop.interpolate({ inputRange: [0, 1], outputRange: [0, big * 0.35] }) },
              { rotate: pop.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '28deg'] }) },
            ],
          }}
        >
          <Lid size={big} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  words: {
    fontFamily: 'Poppins_700Bold',
    color: '#C9962B',
    textShadowColor: 'rgba(120,80,0,0.25)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
});
