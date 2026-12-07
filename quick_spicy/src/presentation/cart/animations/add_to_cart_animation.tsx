import React, { useEffect, useRef, useState } from 'react';
import { Easing, StyleSheet, View } from 'react-native';

import { Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { insertOverlay } from '../../../ui/overlay';

/** Anything measurable — a `useRef<View>()` attached to the start / end element (Flutter's GlobalKey). */
export interface MeasurableKey {
  current: {
    measureInWindow: (cb: (x: number, y: number, width: number, height: number) => void) => void;
  } | null;
}

type Offset = { dx: number; dy: number };
type Size = { width: number; height: number };

function measure(key: MeasurableKey): Promise<{ x: number; y: number; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const node = key.current;
    if (node == null) {
      resolve(null);
      return;
    }
    try {
      node.measureInWindow((x, y, width, height) => {
        if (width === 0 && height === 0 && x === 0 && y === 0) resolve(null);
        else resolve({ x, y, width, height });
      });
    } catch {
      resolve(null);
    }
  });
}

export class AddToCartAnimation {
  static run({
    startKey,
    endKey,
    imageUrl,
    onAnimationComplete,
  }: {
    startKey: MeasurableKey;
    endKey: MeasurableKey;
    imageUrl: string;
    onAnimationComplete: () => void;
  }): void {
    void (async () => {
      const start = await measure(startKey);
      const end = await measure(endKey);

      if (start == null || end == null) {
        onAnimationComplete();
        return;
      }

      const startSize: Size = { width: start.width, height: start.height };
      const endSize: Size = { width: end.width, height: end.height };

      // Animate center-to-center so the flight lands on the middle of the bag
      // icon rather than aligning mismatched top-left corners.
      const startCenter: Offset = { dx: start.x + start.width / 2, dy: start.y + start.height / 2 };
      const endCenter: Offset = { dx: end.x + end.width / 2, dy: end.y + end.height / 2 };

      // The root overlay host paints above the tab bar, so the flight is never
      // hidden mid-flight (Flutter used Overlay.of(context, rootOverlay: true)).
      insertOverlay((remove) => (
        <CinematicMorphImage
          startCenter={startCenter}
          endCenter={endCenter}
          startSize={startSize}
          endSize={endSize}
          imageUrl={imageUrl}
          onComplete={() => {
            remove();
            onAnimationComplete();
          }}
        />
      ));
    })();
  }
}

// Flutter curves.
const easeOut = Easing.bezier(0.0, 0.0, 0.58, 1.0);
const easeIn = Easing.bezier(0.42, 0.0, 1.0, 1.0);
const easeOutBack = Easing.bezier(0.175, 0.885, 0.32, 1.275);
const easeInOutCubic = Easing.bezier(0.645, 0.045, 0.355, 1.0);

/** Flutter `Interval(begin, end, curve)` applied to a 0..1 controller value. */
function interval(t: number, begin: number, end: number, curve: (x: number) => number): number {
  if (t <= begin) return curve(0);
  if (t >= end) return curve(1);
  return curve((t - begin) / (end - begin));
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function CinematicMorphImage({
  startCenter,
  endCenter,
  startSize,
  endSize,
  imageUrl,
  onComplete,
}: {
  startCenter: Offset;
  endCenter: Offset;
  startSize: Size;
  endSize: Size;
  imageUrl: string;
  onComplete: () => void;
}) {
  const palette = usePalette();
  // Total duration: 150 + 300 = 450ms - fast enough to feel instant while
  // keeping the focus/morph/submerge phases proportionally the same.
  const duration = 450;
  const focusEnd = 150 / 450.0;
  const [t, setT] = useState(0);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    let raf = 0;
    let done = false;
    const begin = Date.now();
    const tick = () => {
      const v = Math.min(1, (Date.now() - begin) / duration);
      setT(v);
      if (v < 1) {
        raf = requestAnimationFrame(tick);
      } else if (!done) {
        done = true;
        onCompleteRef.current();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Dim background fades in then out (TweenSequence weighted by focusEnd).
  const dimOpacity =
    t <= focusEnd ? 0.5 * easeOut(t / focusEnd) : 0.5 + (0.0 - 0.5) * easeIn((t - focusEnd) / (1 - focusEnd));

  // Expand Image
  const focusScale = 1.0 + (1.3 - 1.0) * interval(t, 0.0, focusEnd, easeOutBack);

  // Morph Position
  const morphT = interval(t, focusEnd, 1.0, easeInOutCubic);

  // Morph Scale (from 1.3 down to target size)
  const targetScale = clamp(endSize.width / startSize.width, 0.1, 1.0);
  const morphScale = 1.3 + (targetScale - 1.3) * morphT;

  // Fades, shrinks and dips further in the final stretch, as if the item
  // is dropping into and being swallowed by the bag icon.
  const submergeT = interval(t, 0.82, 1.0, easeIn);

  // Track the box's center from startCenter to endCenter. The box is always
  // laid out at startSize and scaled around its own center, so deriving
  // left/top from the center keeps it landing dead-on.
  let centerX = startCenter.dx;
  let centerY = startCenter.dy;

  if (morphT > 0) {
    centerX = startCenter.dx + (endCenter.dx - startCenter.dx) * morphT;
    centerY = startCenter.dy + (endCenter.dy - startCenter.dy) * morphT;
    // Extra dip downward as it drops into the bag.
    centerY += 14.0 * submergeT;
  }

  const x = centerX - startSize.width / 2;
  const y = centerY - startSize.height / 2;

  const baseScale = morphT > 0 ? morphScale : focusScale;
  // Extra shrink beyond the target size, so it looks swallowed rather than just parked on top.
  const currentScale = baseScale * (1.0 - 0.55 * submergeT);
  const opacity = 1.0 - submergeT;
  const isMorphing = morphT > 0;
  const radius = isMorphing ? 40 * morphT + 20 * (1 - morphT) : 20;
  const blur = isMorphing ? 10 : 30;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Dark Barrier */}
      {dimOpacity > 0 && (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(palette.bg(Colors.black), dimOpacity) }]} />
      )}

      {/* The Morphing Image */}
      <View
        style={{
          position: 'absolute',
          left: x,
          top: y,
          width: startSize.width,
          height: startSize.height,
          opacity,
          transform: [{ scale: currentScale }],
          borderRadius: radius,
          backgroundColor: 'transparent',
          // RN: spreadRadius has no equivalent; folded into the shadow radius.
          shadowColor: '#000',
          shadowOpacity: isMorphing ? 0.2 : 0.4,
          shadowRadius: blur / 2 + (isMorphing ? 2 : 10) / 2,
          shadowOffset: { width: 0, height: isMorphing ? 5 : 15 },
          elevation: blur / 2,
        }}
      >
        <View style={{ flex: 1, borderRadius: radius, overflow: 'hidden' }}>
          <SmartImage url={imageUrl} category={ImageCategory.food} width={startSize.width} height={startSize.height} />
        </View>
      </View>
    </View>
  );
}
