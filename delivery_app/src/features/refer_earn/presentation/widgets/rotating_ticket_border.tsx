import React, { useEffect, useId, useState } from 'react';
import { View } from 'react-native';
import Svg, { Defs, FeGaussianBlur, Filter, G, Path } from 'react-native-svg';

import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { ticketOutlinePath } from './referral_ticket_card';

export interface RotatingTicketBorderProps {
  children: React.ReactNode;
  width: number;
  height: number;
  notch: number;
  glowColor?: string;
}

/** Extra canvas around the ticket so the blurred glow can bleed past its edge (Flutter: Clip.none). */
const BLEED = 16;

/**
 * Wraps [children] with a bright sweep of light that continuously travels
 * around the ticket's own scalloped outline, like a rotating progress ring
 * traced along the card's edge instead of a plain circle.
 */
export function RotatingTicketBorder({
  children,
  width,
  height,
  notch,
  glowColor = '#FFD54F',
}: RotatingTicketBorderProps) {
  // AnimationController(duration: 1400ms)..repeat()
  const progress = useRepeatingProgress(1400);
  const filterId = `ticketGlow${useId().replace(/:/g, '')}`;

  const d = ticketOutlinePath({ width, height }, notch);
  const bands = sweepBands({ width, height }, notch, progress, glowColor);

  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      <Svg
        width={width + BLEED * 2}
        height={height + BLEED * 2}
        style={{ position: 'absolute', left: -BLEED, top: -BLEED }}
        pointerEvents="none"
      >
        <Defs>
          <Filter id={filterId} x="-20%" y="-20%" width="140%" height="140%">
            <FeGaussianBlur stdDeviation={6} />
          </Filter>
        </Defs>
        <G transform={`translate(${BLEED}, ${BLEED})`}>
          <Path d={d} fill="none" strokeWidth={1.5} stroke={withAlpha(glowColor, 0.18)} />
          <G filter={`url(#${filterId})`}>
            {bands.map((b, i) => (
              <Path
                key={`g${i}`}
                d={d}
                fill="none"
                stroke={b.color}
                strokeWidth={5.5}
                strokeLinecap="round"
                strokeDasharray={[b.length, Math.max(0.001, b.perimeter - b.length)]}
                strokeDashoffset={-b.start}
              />
            ))}
          </G>
          {bands.map((b, i) => (
            <Path
              key={`c${i}`}
              d={d}
              fill="none"
              stroke={b.color}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeDasharray={[b.length, Math.max(0.001, b.perimeter - b.length)]}
              strokeDashoffset={-b.start}
            />
          ))}
        </G>
      </Svg>
      {children}
    </View>
  );
}

/**
 * RN: SVG has no SweepGradient. The Flutter sweep (stops 0 → .55 → .68 → .75 →
 * .82 → .95 → 1, transparent → glow → white → glow → transparent, rotated by
 * progress·2π) is approximated by layered dash segments along the outline,
 * mapping sweep angle to the same fraction of the perimeter, starting at the
 * right-middle (angle 0) and running clockwise like the path itself.
 */
function sweepBands(
  size: { width: number; height: number },
  notch: number,
  progress: number,
  glowColor: string,
): { start: number; length: number; perimeter: number; color: string }[] {
  const { width: W, height: H } = size;
  const arc = (notch * Math.PI) / 2;
  const perimeter = 2 * (W - 2 * notch) + 2 * (H - 2 * notch) + 4 * arc;
  const angleZero = W - 2 * notch + arc + (H / 2 - notch);
  const band = (from: number, to: number, color: string) => ({
    start: (((angleZero + (from + progress) * perimeter) % perimeter) + perimeter) % perimeter,
    length: (to - from) * perimeter,
    perimeter,
    color,
  });
  return [
    band(0.3, 0.55, withAlpha(glowColor, 0.25)),
    band(0.55, 0.95, withAlpha(glowColor, 0.5)),
    band(0.62, 0.88, withAlpha(glowColor, 0.95)),
    band(0.72, 0.78, Colors.white),
  ];
}

/** A 0→1 value that loops every [durationMs] (AnimationController..repeat()). */
function useRepeatingProgress(durationMs: number): number {
  const [t, setT] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = Date.now();
    const tick = () => {
      setT(((Date.now() - start) % durationMs) / durationMs);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [durationMs]);
  return t;
}
