/**
 * The Christmas theme's decorations (admin → Power Scanning → User App Theme):
 * snow falling over the home header, twinkling gold lights, a swinging bell,
 * holly in the corners, and a cap of snow on the search bar.
 *
 * Everything animates on the native thread and ignores touches.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

/** One value looping 0 → 1 for ever, starting after `delay`. */
function useLoop(duration: number, delay: number, pingPong = false) {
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
const rand = (i: number, salt: number) => {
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
      <Text style={{ fontSize: size, lineHeight: size * 1.15, color: '#FFFFFF' }}>❄</Text>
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
 * Covers the home header: snow and lights over the whole of it, the bell at
 * the top right, holly low in both corners. `bottomInset` keeps the holly
 * clear of the search bar that overlaps the header's bottom edge.
 */
export function ChristmasHeaderFx({ width, height, top, bottomInset }: { width: number; height: number; top: number; bottomInset: number }) {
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
      <View style={{ position: 'absolute', top: top + width * 0.12, right: width * 0.06 }}>
        <Bell size={Math.round(width * 0.11)} />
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
