/**
 * The New Year theme's decorations (admin → Power Scanning → User App Theme):
 * fireworks bursting over the home header, falling confetti, twinkling gold
 * lights and a gold board with the coming year swinging under the profile
 * button; and its splash.
 *
 * Everything animates on the native thread and ignores touches.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient as Fade } from 'expo-linear-gradient';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { rand, useLoop, useSplashNavBar } from './christmas_fx';

/** The year being welcomed: next year in December, this year after that. */
export function newYearOf(now = new Date()): number {
  return now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
}

const SPARK_COLOURS = ['#FFD54A', '#FF5FA2', '#4FE3FF', '#B5FF5A', '#FFFFFF', '#C59BFF', '#FF8A3D'];
const CONFETTI_COLOURS = ['#FFD54A', '#FF5FA2', '#4FE3FF', '#B5FF5A', '#C59BFF', '#FFFFFF'];
const GOLD = '#E8B53A';

/** 0 → 1 over `duration`, then a rest, for ever; the first run after `delay`. */
function useBurstLoop(duration: number, rest: number, delay: number) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
        // Not Animated.delay: React Native counts that as the customer being
        // busy, and the home list then holds back its next restaurants.
        Animated.timing(v, { toValue: 0, delay: rest, duration: 0, useNativeDriver: true }),
      ]),
    );
    const t = setTimeout(() => anim.start(), delay);
    return () => {
      clearTimeout(t);
      anim.stop();
    };
  }, [v, duration, rest, delay]);
  return v;
}

/** One firework: sparks fly out from (x, y), droop a little and fade. */
function Burst({ i, x, y, radius, delay, rest }: { i: number; x: number; y: number; radius: number; delay: number; rest: number }) {
  const v = useBurstLoop(1500, rest, delay);
  const count = 14;
  const colour = SPARK_COLOURS[Math.floor(rand(i, 51) * SPARK_COLOURS.length)];
  const second = SPARK_COLOURS[Math.floor(rand(i, 52) * SPARK_COLOURS.length)];
  const dot = Math.max(3, radius * 0.07);
  return (
    <View style={{ position: 'absolute', left: x, top: y }}>
      {/* The flash where it bursts. */}
      <Animated.View
        style={{
          position: 'absolute',
          left: -radius * 0.25,
          top: -radius * 0.25,
          width: radius * 0.5,
          height: radius * 0.5,
          borderRadius: radius * 0.25,
          backgroundColor: '#FFF6D0',
          opacity: v.interpolate({ inputRange: [0, 0.08, 0.3, 1], outputRange: [0, 0.9, 0, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 0.3], outputRange: [0.2, 1.2], extrapolate: 'clamp' }) }],
        }}
      />
      {Array.from({ length: count }, (_, k) => {
        const a = (k / count) * Math.PI * 2 + rand(i, 53) * 0.5;
        const r = radius * (0.8 + rand(i * 31 + k, 54) * 0.25);
        const dx = Math.cos(a) * r;
        const dy = Math.sin(a) * r;
        return (
          <Animated.View
            key={k}
            style={{
              position: 'absolute',
              left: -dot / 2,
              top: -dot / 2,
              width: dot,
              height: dot,
              borderRadius: dot / 2,
              backgroundColor: k % 2 ? colour : second,
              shadowColor: colour,
              shadowOpacity: 1,
              shadowRadius: 4,
              opacity: v.interpolate({ inputRange: [0, 0.05, 0.6, 1], outputRange: [0, 1, 0.9, 0] }),
              transform: [
                { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) },
                { translateY: v.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, dy * 0.85, dy + radius * 0.3] }) },
                { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1.2, 0.4] }) },
              ],
            }}
          />
        );
      })}
    </View>
  );
}

/** A falling, tumbling strip of confetti. */
function Confetti({ i, width, height }: { i: number; width: number; height: number }) {
  const duration = 4500 + rand(i, 61) * 4000;
  const v = useLoop(duration, rand(i, 62) * duration);
  const w = 5 + rand(i, 63) * 4;
  const h = 9 + rand(i, 64) * 6;
  const sway = 10 + rand(i, 65) * 16;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: rand(i, 66) * (width - w),
        top: -h,
        width: w,
        height: h,
        borderRadius: 1.5,
        backgroundColor: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
        // Fades out near the bottom instead of vanishing at the edge.
        opacity: v.interpolate({ inputRange: [0, 0.75, 1], outputRange: [0.9, 0.9, 0] }),
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, height + h] }) },
          { translateX: v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, sway, 0, -sway, 0] }) },
          { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${rand(i, 67) > 0.5 ? 540 : -540}deg`] }) },
          { rotateX: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '180deg', '360deg'] }) },
        ],
      }}
    />
  );
}

/** A gold fleck that twinkles where it is. */
function Twinkle({ i, width, height, colour = '#FFE08A' }: { i: number; width: number; height: number; colour?: string }) {
  const v = useLoop(800 + rand(i, 71) * 1300, rand(i, 72) * 1500, true);
  const size = 2.5 + rand(i, 73) * 4;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: rand(i, 74) * width,
        top: rand(i, 75) * height,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colour,
        shadowColor: '#FFC940',
        shadowOpacity: 1,
        shadowRadius: 5,
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.1, 1] }),
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.3] }) }],
      }}
    />
  );
}

/** A gold board with the year on it, hung on two strings, swinging gently. */
function YearSign({ size, year }: { size: number; year: number }) {
  const v = useLoop(1300, 0, true);
  const w = size * 1.35;
  const h = size * 0.62;
  const strings = size * 0.3;
  return (
    <Animated.View
      style={{
        width: w,
        height: strings + h,
        transformOrigin: 'top',
        transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-7deg', '7deg'] }) }],
      }}
    >
      <View style={{ position: 'absolute', top: 0, left: w * 0.22, width: 1.5, height: strings + 2, backgroundColor: GOLD }} />
      <View style={{ position: 'absolute', top: 0, right: w * 0.22, width: 1.5, height: strings + 2, backgroundColor: GOLD }} />
      <View style={{ position: 'absolute', top: strings, width: w, height: h, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="nyGold" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#FFF0B3" />
              <Stop offset="0.5" stopColor="#F2C14E" />
              <Stop offset="1" stopColor="#C98A12" />
            </LinearGradient>
          </Defs>
          <Rect x={1} y={1} width={w - 2} height={h - 2} rx={h * 0.22} fill="url(#nyGold)" stroke="#A8730E" strokeWidth={1.5} />
        </Svg>
        <Text style={[styles.signText, { fontSize: h * 0.52, lineHeight: h * 0.68 }]}>{year}</Text>
      </View>
    </Animated.View>
  );
}

/**
 * Covers the home header: fireworks in its upper part, confetti and gold
 * lights over all of it, and the year board hanging at `sign` (its top-centre
 * point, from the header's top and right edges) when one is given.
 */
export function NewYearHeaderFx({
  width,
  height,
  sign,
}: {
  width: number;
  height: number;
  sign?: { top: number; centreFromRight: number; size: number };
}) {
  const year = useMemo(() => newYearOf(), []);
  const confetti = useMemo(() => Array.from({ length: 16 }, (_, i) => i), []);
  const twinkles = useMemo(() => Array.from({ length: 10 }, (_, i) => i), []);
  const bursts = useMemo(() => Array.from({ length: 4 }, (_, i) => i), []);
  if (width <= 0 || height <= 0) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {twinkles.map((i) => (
        <Twinkle key={`t${i}`} i={i} width={width} height={height * 0.8} />
      ))}
      {bursts.map((i) => (
        <Burst
          key={`b${i}`}
          i={i}
          // Spread across the width, kept off the sign on the right.
          x={width * (0.12 + 0.2 * i + rand(i, 81) * 0.08)}
          y={height * (0.25 + rand(i, 82) * 0.3)}
          radius={width * (0.1 + rand(i, 83) * 0.05)}
          delay={i * 900 + rand(i, 84) * 400}
          rest={1800 + rand(i, 85) * 1500}
        />
      ))}
      {confetti.map((i) => (
        <Confetti key={`c${i}`} i={i} width={width} height={height} />
      ))}
      {sign && (
        <View style={{ position: 'absolute', top: sign.top, right: sign.centreFromRight - (sign.size * 1.35) / 2 }}>
          <YearSign size={sign.size} year={year} />
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// New Year splash
// ---------------------------------------------------------------------------

/** How long the New Year splash runs before the app moves on. */
const SPLASH_MS = 5000;

/**
 * The New Year splash: a night sky lit by fireworks, "Happy New Year" fading
 * in and the year springing up in gold, confetti over it all. `onDone` at the
 * end, or on tap.
 */
export function NewYearSplash({ onDone }: { onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const year = useMemo(() => newYearOf(), []);
  const finish = useRef(onDone);
  finish.current = onDone;
  const finished = useRef(false);
  const done = useRef(() => {
    if (finished.current) return;
    finished.current = true;
    finish.current();
  });
  useSplashNavBar('#35196A');
  const stars = useMemo(() => Array.from({ length: 30 }, (_, i) => i), []);
  const bursts = useMemo(() => Array.from({ length: 7 }, (_, i) => i), []);
  const confetti = useMemo(() => Array.from({ length: 26 }, (_, i) => i), []);

  const words = useRef(new Animated.Value(0)).current;
  const big = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.sequence([
      Animated.delay(500),
      Animated.timing(words, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(big, { toValue: 1, friction: 4, tension: 60, useNativeDriver: true }),
    ]);
    anim.start();
    const t = setTimeout(() => done.current(), SPLASH_MS);
    return () => {
      anim.stop();
      clearTimeout(t);
    };
  }, [words, big]);

  return (
    <Pressable onPress={() => done.current()} style={StyleSheet.absoluteFill}>
      <Fade colors={['#07061F', '#160F45', '#35196A']} style={StyleSheet.absoluteFill} />
      {stars.map((i) => (
        <Twinkle key={`s${i}`} i={i + 100} width={width} height={height * 0.7} colour="#FFFFFF" />
      ))}
      {bursts.map((i) => (
        <Burst
          key={`b${i}`}
          i={i + 10}
          x={width * (0.12 + rand(i, 91) * 0.76)}
          y={height * (0.08 + rand(i, 92) * 0.5)}
          radius={width * (0.14 + rand(i, 93) * 0.08)}
          delay={i * 380 + rand(i, 94) * 300}
          rest={700 + rand(i, 95) * 900}
        />
      ))}

      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: height * 0.34, alignItems: 'center' }}>
        <Animated.Text
          style={[
            styles.happy,
            {
              fontSize: width * 0.085,
              opacity: words,
              transform: [{ translateY: words.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
            },
          ]}
        >
          Happy New Year
        </Animated.Text>
        <Animated.Text
          style={[
            styles.year,
            {
              fontSize: width * 0.26,
              lineHeight: width * 0.32,
              opacity: big,
              transform: [{ scale: big.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }],
            },
          ]}
        >
          {year}
        </Animated.Text>
        <Animated.Text style={[styles.from, { fontSize: width * 0.065, opacity: big }]}>from Quick Spicy</Animated.Text>
      </View>

      {confetti.map((i) => (
        <Confetti key={`c${i}`} i={i + 200} width={width} height={height} />
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  signText: {
    fontFamily: 'Poppins_700Bold',
    color: '#5A2E00',
    includeFontPadding: false,
  },
  happy: {
    fontFamily: 'Poppins_600SemiBold',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  year: {
    fontFamily: 'Poppins_700Bold',
    color: GOLD,
    textShadowColor: 'rgba(255,200,60,0.7)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 18,
  },
  from: {
    // The phone's own script face: nothing to download.
    fontFamily: Platform.select({ ios: 'Snell Roundhand', default: 'cursive' }),
    color: 'rgba(255,255,255,0.9)',
    marginTop: 6,
  },
});
