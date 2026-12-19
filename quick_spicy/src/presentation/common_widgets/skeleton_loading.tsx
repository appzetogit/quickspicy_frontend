import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Easing, ScrollView, View, type DimensionValue } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { h, r, w } from '../../ui/screen_util';
import { Colors, usePalette, withAlpha } from '../branding/app_colors';
import { useAppTheme } from '../branding/app_theme';

/** Shared 0→1 shimmer phase (1500ms, repeating) for the boxes inside a ShimmerContainer. */
const ShimmerContext = createContext<Animated.Value | null>(null);

const AnimatedGradient = Animated.createAnimatedComponent(LinearGradient);

/**
 * Animated gradient shimmer container for skeleton loading state.
 *
 * RN: Flutter paints one gradient over every opaque pixel of the child
 * (ShaderMask, srcATop). Without a mask view, each [SkeletonBox] inside
 * paints the same moving gradient over itself instead — same colors, timing
 * and travel, measured per box rather than across the whole container.
 */
export function ShimmerContainer({ child, children }: { child?: React.ReactNode; children?: React.ReactNode }) {
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(phase, { toValue: 1, duration: 1500, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [phase]);
  return <ShimmerContext.Provider value={phase}>{child ?? children}</ShimmerContext.Provider>;
}

function toDimension(v: number | DimensionValue): DimensionValue {
  return typeof v === 'number' && !Number.isFinite(v) ? '100%' : v;
}

export interface SkeletonBoxProps {
  /** `double.infinity` (Infinity) fills the width. */
  width: number | DimensionValue;
  height: number | DimensionValue;
  borderRadius?: number;
}

/** Simple rounded skeleton placeholder block. */
export function SkeletonBox({ width, height, borderRadius = 8 }: SkeletonBoxProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const phase = useContext(ShimmerContext);
  const [boxW, setBoxW] = useState(0);
  const isDark = theme.isDark;
  const color = isDark ? palette.bg('#1E293B') : palette.bg('#EBEBF4');
  const baseColor = isDark ? '#1E293B' : '#EBEBF4';
  const highlightColor = isDark ? '#334155' : '#F8F8FC';

  return (
    <View
      onLayout={phase ? (e) => setBoxW(e.nativeEvent.layout.width) : undefined}
      style={{
        width: toDimension(width),
        height: toDimension(height),
        backgroundColor: phase ? baseColor : color,
        borderRadius: r(borderRadius),
        overflow: 'hidden',
      }}
    >
      {phase && boxW > 0 && (
        // Gradient spans one box width, starting centred on the box and
        // travelling 1.5 widths right (Alignment(-1 + 3t) → (1 + 3t)).
        <AnimatedGradient
          colors={[baseColor, highlightColor, baseColor]}
          locations={[0, 0.5, 1]}
          start={{ x: 0, y: 0.35 }}
          end={{ x: 1, y: 0.65 }}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width: boxW,
            transform: [{ translateX: phase.interpolate({ inputRange: [0, 1], outputRange: [0, boxW * 1.5] }) }],
          }}
        />
      )}
    </View>
  );
}

/** Pre-built skeleton layout for restaurant cards (Home & Search). */
export function SkeletonRestaurantCard() {
  return (
    <ShimmerContainer>
      <View style={{ marginBottom: h(16) }}>
        <SkeletonBox width={Infinity} height={h(160)} borderRadius={16} />
        <View style={{ height: h(12) }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <SkeletonBox width={w(180)} height={h(18)} borderRadius={4} />
          <SkeletonBox width={w(44)} height={h(18)} borderRadius={4} />
        </View>
        <View style={{ height: h(6) }} />
        <SkeletonBox width={w(130)} height={h(14)} borderRadius={4} />
      </View>
    </ShimmerContainer>
  );
}

/** Pre-built list of skeleton restaurant cards. */
export function SkeletonRestaurantList({ count = 3 }: { count?: number }) {
  return (
    <ScrollView>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonRestaurantCard key={i} />
      ))}
    </ScrollView>
  );
}

/** Pre-built skeleton layout for food item cards (Restaurant Menu). */
export function SkeletonFoodItemCard() {
  return (
    <ShimmerContainer>
      <View style={{ paddingVertical: h(12), flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <SkeletonBox width={w(20)} height={h(20)} borderRadius={4} />
          <View style={{ height: h(8) }} />
          <SkeletonBox width={w(160)} height={h(18)} borderRadius={4} />
          <View style={{ height: h(6) }} />
          <SkeletonBox width={w(70)} height={h(16)} borderRadius={4} />
          <View style={{ height: h(8) }} />
          <SkeletonBox width={w(200)} height={h(12)} borderRadius={4} />
        </View>
        <View style={{ width: w(16) }} />
        <SkeletonBox width={w(110)} height={h(110)} borderRadius={16} />
      </View>
    </ShimmerContainer>
  );
}

/** Pre-built skeleton layout for Banners & Offer Promos. */
export function SkeletonBanner({ height = 140 }: { height?: number }) {
  return (
    <ShimmerContainer>
      <SkeletonBox width={Infinity} height={h(height)} borderRadius={20} />
    </ShimmerContainer>
  );
}

/** Pre-built skeleton layout for Order Cards (My Orders). */
export function SkeletonOrderCard() {
  return (
    <ShimmerContainer>
      <View
        style={{
          marginBottom: h(14),
          padding: r(16),
          borderRadius: r(18),
          borderWidth: 1,
          borderColor: withAlpha(Colors.grey, 0.15),
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <SkeletonBox width={w(50)} height={h(50)} borderRadius={12} />
          <View style={{ width: w(12) }} />
          <View style={{ flex: 1 }}>
            <SkeletonBox width={w(140)} height={h(16)} borderRadius={4} />
            <View style={{ height: h(6) }} />
            <SkeletonBox width={w(100)} height={h(12)} borderRadius={4} />
          </View>
          <SkeletonBox width={w(60)} height={h(22)} borderRadius={12} />
        </View>
        <View style={{ height: h(12) }} />
        <SkeletonBox width={Infinity} height={h(1)} />
        <View style={{ height: h(12) }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <SkeletonBox width={w(80)} height={h(14)} borderRadius={4} />
          <SkeletonBox width={w(90)} height={h(32)} borderRadius={10} />
        </View>
      </View>
    </ShimmerContainer>
  );
}

/** Pre-built list of order skeleton cards. */
export function SkeletonOrderList({ count = 3 }: { count?: number }) {
  return (
    <ScrollView>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonOrderCard key={i} />
      ))}
    </ScrollView>
  );
}

/** Pre-built skeleton for Order Tracking Screen. */
export function SkeletonOrderTracking() {
  return (
    <ShimmerContainer>
      <View style={{ padding: r(20) }}>
        <SkeletonBox width={Infinity} height={h(220)} borderRadius={24} />
        <View style={{ height: h(20) }} />
        <SkeletonBox width={w(180)} height={h(20)} borderRadius={4} />
        <View style={{ height: h(8) }} />
        <SkeletonBox width={w(120)} height={h(14)} borderRadius={4} />
        <View style={{ height: h(24) }} />
        <SkeletonBox width={Infinity} height={h(120)} borderRadius={18} />
      </View>
    </ShimmerContainer>
  );
}

/** Pre-built skeleton for Notifications. */
export function SkeletonNotificationList({ count = 4 }: { count?: number }) {
  return (
    <ShimmerContainer>
      <ScrollView>
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={{ marginBottom: h(12), padding: r(14), flexDirection: 'row', alignItems: 'center' }}>
            <SkeletonBox width={w(44)} height={h(44)} borderRadius={22} />
            <View style={{ width: w(12) }} />
            <View style={{ flex: 1 }}>
              <SkeletonBox width={w(150)} height={h(16)} borderRadius={4} />
              <View style={{ height: h(6) }} />
              <SkeletonBox width={w(220)} height={h(12)} borderRadius={4} />
            </View>
          </View>
        ))}
      </ScrollView>
    </ShimmerContainer>
  );
}

/** Pre-built skeleton for Chat Screen. */
export function SkeletonChatList() {
  return (
    <ShimmerContainer>
      <View style={{ padding: r(16) }}>
        <View style={{ alignItems: 'flex-start' }}>
          <SkeletonBox width={w(200)} height={h(40)} borderRadius={16} />
        </View>
        <View style={{ height: h(12) }} />
        <View style={{ alignItems: 'flex-end' }}>
          <SkeletonBox width={w(160)} height={h(40)} borderRadius={16} />
        </View>
        <View style={{ height: h(12) }} />
        <View style={{ alignItems: 'flex-start' }}>
          <SkeletonBox width={w(240)} height={h(50)} borderRadius={16} />
        </View>
      </View>
    </ShimmerContainer>
  );
}

/** A sideways row of tiles with a line of text under each (Home's rails). */
export function SkeletonTileRow({ width, height, count = 5, radius = 16, inset = 16 }: { width: number; height: number; count?: number; radius?: number; inset?: number }) {
  return (
    <ShimmerContainer>
      <View style={{ flexDirection: 'row', overflow: 'hidden', paddingLeft: inset, paddingVertical: h(8) }}>
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={{ marginRight: w(12), alignItems: 'center' }}>
            <SkeletonBox width={width} height={height} borderRadius={radius} />
            <View style={{ height: h(8) }} />
            <SkeletonBox width={width * 0.7} height={h(10)} borderRadius={4} />
          </View>
        ))}
      </View>
    </ShimmerContainer>
  );
}

/** Dish rows, for a menu that is still loading. */
export function SkeletonMenu({ count = 4 }: { count?: number }) {
  return (
    <View style={{ paddingHorizontal: w(16) }}>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonFoodItemCard key={i} />
      ))}
    </View>
  );
}

/** Restaurant cards without their own scrolling, for use inside a page. */
export function SkeletonRestaurants({ count = 2 }: { count?: number }) {
  return (
    <View style={{ paddingHorizontal: w(12) }}>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonRestaurantCard key={i} />
      ))}
    </View>
  );
}
