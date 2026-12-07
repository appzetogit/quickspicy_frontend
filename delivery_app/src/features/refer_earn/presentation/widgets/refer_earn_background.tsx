import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

export interface ReferEarnBackgroundProps {
  children: React.ReactNode;
}

/**
 * The dark green vignette backdrop used across the Refer & Earn flow —
 * a deep green glow fading out to near-black at the edges.
 */
export function ReferEarnBackground({ children }: ReferEarnBackgroundProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  // RadialGradient(center: Alignment(0, -0.35), radius: 1.3): radius is a
  // fraction of the shortest side of the box.
  const cx = width / 2;
  const cy = height / 2 + -0.35 * (height / 2);
  const radius = 1.3 * Math.min(width, height);

  return (
    <View
      style={{ flex: 1, backgroundColor: '#000000' }}
      onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
    >
      {width > 0 && height > 0 ? (
        <Svg style={StyleSheet.absoluteFill} width={width} height={height}>
          <Defs>
            <RadialGradient id="referEarnBg" cx={cx} cy={cy} r={radius} fx={cx} fy={cy} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor="#1D4626" />
              <Stop offset="0.45" stopColor="#0B2313" />
              <Stop offset="0.75" stopColor="#060F08" />
              <Stop offset="1" stopColor="#000000" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={width} height={height} fill="url(#referEarnBg)" />
        </Svg>
      ) : null}
      {children}
    </View>
  );
}

ReferEarnBackground.solid = '#07120A';
