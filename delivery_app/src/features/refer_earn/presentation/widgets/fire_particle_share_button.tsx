import React, { useEffect, useId, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, FeGaussianBlur, Filter, G } from 'react-native-svg';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Colors, lerpColor, withAlpha } from '../../../../presentation/branding/app_colors';

export interface FireParticleShareButtonProps {
  onPressed: () => void;
  label?: string;
}

const _emberColors = ['#FFD54F', '#FAC015', '#EAB308'];

interface Ember {
  baseAngle: number;
  orbitRadiusX: number;
  orbitRadiusY: number;
  speed: number;
  size: number;
  phase: number;
  color: string;
}

/** Deterministic PRNG so the ember layout is stable, like Dart's `Random(7)`. */
function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildEmbers(): Ember[] {
  const rnd = seededRandom(7);
  return Array.from({ length: 10 }, (_, i) => ({
    baseAngle: ((2 * Math.PI) / 10) * i,
    orbitRadiusX: 95 + rnd() * 25,
    orbitRadiusY: 34 + rnd() * 10,
    speed: 0.5 + rnd() * 0.5,
    size: 2.0 + rnd() * 2.5,
    phase: rnd() * 2 * Math.PI,
    color: _emberColors[i % _emberColors.length],
  }));
}

/**
 * The "Share ticket" call-to-action: a pulsing 3D-styled pill button with
 * tiny warm-colored embers drifting around it.
 */
export function FireParticleShareButton({ onPressed, label = 'Share ticket' }: FireParticleShareButtonProps) {
  const theme = useAppTheme();
  const primary = theme.primaryColor;
  const embers = useMemo(buildEmbers, []);
  const [pressed, setPressed] = useState(false);
  const filterId = `emberGlow${useId().replace(/:/g, '')}`;

  // AnimationController(duration: 4s)..repeat()
  const [t, setT] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = Date.now();
    const tick = () => {
      setT(((Date.now() - start) % 4000) / 4000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const pulse = 1.0 + 0.03 * Math.sin(t * 2 * Math.PI);
  const cx = 260 / 2;
  const cy = 110 / 2;

  return (
    <View style={{ width: 260, height: 110, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={260} height={110} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <Filter id={filterId} x="-200%" y="-200%" width="500%" height="500%">
            <FeGaussianBlur stdDeviation={3} />
          </Filter>
        </Defs>
        {embers.map((e, i) => {
          const angle = e.baseAngle + t * 2 * Math.PI * e.speed;
          const wobble = Math.sin(t * 2 * Math.PI * 2 + e.phase);
          const dx = cx + Math.cos(angle) * (e.orbitRadiusX + wobble * 4);
          const dy = cy + Math.sin(angle) * (e.orbitRadiusY + wobble * 3);
          const opacity = Math.min(
            1,
            Math.max(0, 0.35 + 0.65 * ((Math.sin(t * 2 * Math.PI * 1.3 + e.phase) + 1) / 2)),
          );
          return (
            <G key={i}>
              <Circle cx={dx} cy={dy} r={e.size} fill={withAlpha(e.color, opacity * 0.9)} filter={`url(#${filterId})`} />
              <Circle cx={dx} cy={dy} r={e.size * 0.4} fill={withAlpha(Colors.white, opacity * 0.8)} />
            </G>
          );
        })}
      </Svg>
      <View style={{ transform: [{ scale: pulse * (pressed ? 0.95 : 1.0) }] }}>
        <Pressable
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          onPress={onPressed}
          style={{
            borderRadius: 30,
            // BoxShadow(primary @ .55, blur 18, offset (0, 6)) + BoxShadow(black @ .35, blur 6, offset (0, 3))
            shadowColor: primary,
            shadowOpacity: 0.55,
            shadowRadius: 9,
            shadowOffset: { width: 0, height: 6 },
            elevation: 9,
          }}
        >
          <LinearGradient
            colors={[lerpColor(primary, Colors.white, 0.22), primary, lerpColor(primary, Colors.black, 0.25)]}
            locations={[0.0, 0.45, 1.0]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 40,
              paddingVertical: 16,
              borderRadius: 30,
              borderWidth: 1,
              borderColor: withAlpha(Colors.white, 0.35),
            }}
          >
            <Icon name="upload" color={Colors.white} size={18} />
            <View style={{ width: 8 }} />
            <Text style={{ color: Colors.white, fontSize: 16, fontWeight: '700' }}>{label}</Text>
          </LinearGradient>
        </Pressable>
      </View>
    </View>
  );
}
