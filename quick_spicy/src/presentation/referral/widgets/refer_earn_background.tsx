import React from 'react';
import { LinearGradient } from 'expo-linear-gradient';

export function ReferEarnBackground({ child, children }: { child?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <LinearGradient
      colors={['#0B2418', '#04120C']}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={{ width: '100%', height: '100%' }}
    >
      {child ?? children}
    </LinearGradient>
  );
}

ReferEarnBackground.solid = '#0B2418';
