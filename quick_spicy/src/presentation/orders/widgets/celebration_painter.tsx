import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';
import { AppColors, Colors, withAlpha } from '../../branding/app_colors';

export enum ParticleType {
  confetti = 'confetti',
  sparkle = 'sparkle',
  food = 'food',
}

export class Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  readonly color: string;
  readonly size: number;
  readonly type: ParticleType;
  readonly text: string | null; // For food emojis
  rotation: number;
  rotationSpeed: number;
  life: number; // 1.0 to 0.0

  constructor(p: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    color: string;
    size: number;
    type: ParticleType;
    text?: string | null;
    rotation: number;
    rotationSpeed: number;
    life?: number;
  }) {
    this.x = p.x;
    this.y = p.y;
    this.vx = p.vx;
    this.vy = p.vy;
    this.color = p.color;
    this.size = p.size;
    this.type = p.type;
    this.text = p.text ?? null;
    this.rotation = p.rotation;
    this.rotationSpeed = p.rotationSpeed;
    this.life = p.life ?? 1.0;
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** CustomPainter → an absolutely-filled SVG layer. */
export function CelebrationPainter({ particles, progress }: { particles: Particle[]; progress: number }) {
  if (particles.length === 0 || progress >= 1.0) return null;

  // We'll fade everything out as progress nears 1.0
  const globalAlpha = progress > 0.8 ? (1.0 - progress) / 0.2 : 1.0;
  const deg = (rad: number) => (rad * 180) / Math.PI;

  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      {particles.map((p, i) => {
        if (p.life <= 0) return null;
        const pAlpha = clamp(p.life * globalAlpha, 0.0, 1.0);
        const color = withAlpha(p.color, pAlpha);
        const transform = `translate(${p.x}, ${p.y}) rotate(${deg(p.rotation)})`;

        if (p.type === ParticleType.confetti) {
          // Draw a small rectangle
          return (
            <G key={i} transform={transform}>
              <Rect x={-p.size / 2} y={-(p.size * 0.6) / 2} width={p.size} height={p.size * 0.6} fill={color} />
            </G>
          );
        }
        if (p.type === ParticleType.sparkle) {
          // A circle with a tiny glow (MaskFilter.blur → a faint halo), then a white core.
          return (
            <G key={i} transform={transform}>
              <Circle r={p.size + 2} fill={color} opacity={0.6} />
              <Circle r={p.size} fill={color} />
              <Circle r={p.size * 0.5} fill={withAlpha(Colors.white, pAlpha)} />
            </G>
          );
        }
        if (p.type === ParticleType.food && p.text != null) {
          return (
            <G key={i} transform={transform}>
              <SvgText
                fontSize={p.size}
                fill={withAlpha(Colors.white, pAlpha)}
                textAnchor="middle"
                alignmentBaseline="middle"
              >
                {p.text}
              </SvgText>
            </G>
          );
        }
        return null;
      })}
    </Svg>
  );
}

const DURATION_MS = 3500;

export function CelebrationEffect({ child }: { child: React.ReactNode }) {
  const { width, height } = useWindowDimensions();
  const particles = useRef<Particle[]>([]);
  const [progress, setProgress] = useState(0);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    let raf = 0;
    let start = 0;

    const initParticles = () => {
      const colors = [AppColors.primary, AppColors.primaryLight, '#FFD56F', Colors.white];
      const list: Particle[] = [];

      // Create small burst from left and right
      for (let side = 0; side < 2; side++) {
        const startX = side === 0 ? width * 0.15 : width * 0.85;
        const startY = height * 0.25;

        // Confetti & Sparkles (reduced count & smaller sizes)
        for (let i = 0; i < 15; i++) {
          const angle =
            side === 0 ? -Math.PI / 2 + Math.random() * (Math.PI / 2) : -Math.PI + Math.random() * (Math.PI / 2);

          const speed = 120 + Math.random() * 180;
          const type = Math.random() > 0.7 ? ParticleType.sparkle : ParticleType.confetti;

          list.push(
            new Particle({
              x: startX,
              y: startY,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              color: colors[Math.floor(Math.random() * colors.length)],
              size: 3 + Math.random() * 4, // Small, elegant size: 3 to 7px
              type,
              rotation: Math.random() * Math.PI,
              rotationSpeed: (Math.random() - 0.5) * 4,
              life: 0.7 + Math.random() * 0.3,
            }),
          );
        }
      }
      particles.current = list;
    };

    const updateParticles = () => {
      const dt = 0.016;
      const gravity = 350.0;
      for (const p of particles.current) {
        if (p.life <= 0) continue;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += gravity * dt;
        p.vx *= 0.96;
        p.rotation += p.rotationSpeed * dt;
        p.life -= 0.012; // Crisp, fast fade out
      }
    };

    const tick = (now: number) => {
      if (start === 0) start = now;
      const value = Math.min(1, (now - start) / DURATION_MS);
      updateParticles();
      setProgress(value); // trigger repaint
      if (value >= 1) {
        setCompleted(true);
        return;
      }
      raf = requestAnimationFrame(tick);
    };

    // addPostFrameCallback
    raf = requestAnimationFrame(() => {
      initParticles();
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={{ flex: 1 }}>
      {child}
      {!completed && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <CelebrationPainter particles={particles.current} progress={progress} />
        </View>
      )}
    </View>
  );
}
