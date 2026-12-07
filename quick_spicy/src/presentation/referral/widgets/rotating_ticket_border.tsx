import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Defs, G, Mask, Path, Polygon } from 'react-native-svg';
import { AppColors, Colors, lerpColor, parseColor, toCss } from '../../branding/app_colors';
import { ticketOutlinePath } from './ticket_clipper';

const AnimatedG = Animated.createAnimatedComponent(G);

/** Room around the ticket for the glow (blur sigma 6 on a 5.5 stroke). */
const PAD = 16;
/** Number of wedges approximating the sweep gradient. */
const WEDGES = 90;

/** SweepGradient colors / stops: transparent → primary → white → primary → transparent. */
function sweepColorAt(t: number): string {
  const transparentPrimary = toCss({ ...parseColor(AppColors.primary), a: 0 });
  const stops: [number, string][] = [
    [0.0, transparentPrimary],
    [0.45, AppColors.primary],
    [0.5, Colors.white],
    [0.55, AppColors.primary],
    [1.0, transparentPrimary],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (t >= t0 && t <= t1) return lerpColor(c0, c1, (t - t0) / (t1 - t0));
  }
  return transparentPrimary;
}

export interface RotatingTicketBorderProps {
  width: number;
  height: number;
  notch?: number;
  child?: React.ReactNode;
  children?: React.ReactNode;
}

/**
 * A light streak that runs round the ticket outline (1400ms per turn): a
 * rotating sweep gradient stroked along the ticket path, with a blurred glow
 * under a crisp 2.4px core.
 *
 * RN: react-native-svg has no SweepGradient or MaskFilter.blur — the sweep is
 * built from 90 coloured wedges masked to the outline stroke and rotated, and
 * the blur is approximated with stacked, wider, fainter strokes.
 */
export function RotatingTicketBorder({ width, height, notch = 14.0, child, children }: RotatingTicketBorderProps) {
  const progress = useRef(new Animated.Value(0)).current;
  const maskId = useRef(`ticketMask${Math.random().toString(36).slice(2)}`).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(progress, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: false }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress]);

  const cx = width / 2 + PAD;
  const cy = height / 2 + PAD;
  const radius = Math.sqrt(width * width + height * height) / 2 + PAD * 2;

  // Wedge k covers sweep fraction [k/N, (k+1)/N]; angle 0 is +x, clockwise.
  const wedges = useMemo(() => {
    const out: React.ReactNode[] = [];
    for (let k = 0; k < WEDGES; k++) {
      const a0 = (k / WEDGES) * 2 * Math.PI;
      const a1 = ((k + 1) / WEDGES) * 2 * Math.PI + 0.01;
      const color = sweepColorAt((k + 0.5) / WEDGES);
      const pts = [
        `${cx},${cy}`,
        `${cx + radius * Math.cos(a0)},${cy + radius * Math.sin(a0)}`,
        `${cx + radius * Math.cos(a1)},${cy + radius * Math.sin(a1)}`,
      ].join(' ');
      out.push(<Polygon key={k} points={pts} fill={color} />);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cx, cy, radius, AppColors.primary]);

  const d = ticketOutlinePath({ width, height }, notch);

  return (
    <View style={{ width, height }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: -PAD, top: -PAD }}>
        <Svg width={width + PAD * 2} height={height + PAD * 2}>
          <Defs>
            <Mask id={maskId} x={0} y={0} width={width + PAD * 2} height={height + PAD * 2} maskUnits="userSpaceOnUse">
              <G transform={`translate(${PAD}, ${PAD})`}>
                {/* 1. Outer blur glow (5.5 stroke, sigma 6) */}
                <Path d={d} fill="none" stroke="white" strokeOpacity={0.1} strokeWidth={17.5} />
                <Path d={d} fill="none" stroke="white" strokeOpacity={0.18} strokeWidth={11.5} />
                <Path d={d} fill="none" stroke="white" strokeOpacity={0.3} strokeWidth={5.5} />
                {/* 2. Inner crisp core */}
                <Path d={d} fill="none" stroke="white" strokeWidth={2.4} />
              </G>
            </Mask>
          </Defs>
          <G mask={`url(#${maskId})`}>
            <AnimatedG
              rotation={progress.interpolate({ inputRange: [0, 1], outputRange: [0, 360] }) as any}
              origin={`${cx}, ${cy}`}
            >
              {wedges}
            </AnimatedG>
          </G>
        </Svg>
      </View>
      {child ?? children}
    </View>
  );
}
