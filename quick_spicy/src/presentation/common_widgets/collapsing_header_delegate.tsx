import React from 'react';
import { Animated, View } from 'react-native';

type AnimatedNumber = Animated.Value | Animated.AnimatedInterpolation<number> | Animated.AnimatedNode;

/**
 * Renders [banner] behind a single fixed-height "sticky block" that travels
 * from its expanded position (floating over the banner) to its collapsed
 * position (pinned below the status bar) as the user scrolls, tracking
 * [shrinkOffset] 1:1 so it never desyncs or snaps. The banner fades and
 * drifts upward in the same motion, and a solid backdrop + shadow fade in
 * behind the block as it approaches fully collapsed, so the pinned header
 * reads as an elevated surface once the banner is gone.
 *
 * Shared between Home and 99 Store so both screens scroll identically.
 *
 * RN: there are no slivers. `build(shrinkOffset)` returns the header element;
 * pass the scroll offset as an `Animated.Value` (e.g. from
 * `Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }])`) so
 * it tracks the scroll natively. Render it pinned (absolute at the top of the
 * screen, or as a sticky header) and pad the content by [maxExtent]. Its
 * painted height shrinks from [maxExtent] to [minExtent] like the sliver.
 */
export class CollapsingHeaderDelegate {
  readonly expandedExtent: number;
  readonly collapsedExtent: number;
  readonly expandedBlockTop: number;
  readonly collapsedBlockTop: number;
  readonly blockHeight: number;
  readonly backdropColor: string;
  readonly banner: React.ReactNode;
  readonly stickyBlock: React.ReactNode;
  readonly bannerDriftUp: number;

  constructor(p: {
    expandedExtent: number;
    collapsedExtent: number;
    expandedBlockTop: number;
    collapsedBlockTop: number;
    blockHeight: number;
    backdropColor: string;
    banner: React.ReactNode;
    stickyBlock: React.ReactNode;
    bannerDriftUp?: number;
  }) {
    this.expandedExtent = p.expandedExtent;
    this.collapsedExtent = p.collapsedExtent;
    this.expandedBlockTop = p.expandedBlockTop;
    this.collapsedBlockTop = p.collapsedBlockTop;
    this.blockHeight = p.blockHeight;
    this.backdropColor = p.backdropColor;
    this.banner = p.banner;
    this.stickyBlock = p.stickyBlock;
    this.bannerDriftUp = p.bannerDriftUp ?? 30;
  }

  get maxExtent(): number {
    return this.expandedExtent;
  }

  get minExtent(): number {
    return this.collapsedExtent;
  }

  build(shrinkOffset: number | AnimatedNumber, _overlapsContent = false): React.ReactElement {
    return <CollapsingHeader delegate={this} shrinkOffset={shrinkOffset} />;
  }

  shouldRebuild(_oldDelegate: CollapsingHeaderDelegate): boolean {
    return true;
  }
}

/** Component form of [CollapsingHeaderDelegate.build]. */
export function CollapsingHeader({
  delegate: d,
  shrinkOffset,
}: {
  delegate: CollapsingHeaderDelegate;
  shrinkOffset: number | AnimatedNumber;
}) {
  const offset: any = typeof shrinkOffset === 'number' ? new Animated.Value(shrinkOffset) : shrinkOffset;
  const range = d.expandedExtent - d.collapsedExtent;

  // t: 0 expanded → 1 collapsed, clamped.
  const t: Animated.AnimatedInterpolation<number> =
    range > 0
      ? offset.interpolate({ inputRange: [0, range], outputRange: [0, 1], extrapolate: 'clamp' })
      : new Animated.Value(1).interpolate({ inputRange: [0, 1], outputRange: [1, 1] });
  const lerp = (a: number, b: number) => t.interpolate({ inputRange: [0, 1], outputRange: [a, b] });

  const extent = lerp(d.expandedExtent, d.collapsedExtent);
  const blockTop = lerp(d.expandedBlockTop, d.collapsedBlockTop);
  const bannerTop = lerp(0, -d.bannerDriftUp);
  const bannerOpacity = lerp(1, 0);
  const backdropHeight = d.expandedBlockTop + d.blockHeight;

  return (
    <Animated.View style={{ height: extent, overflow: 'hidden' }}>
      {/* Banner: fades out and drifts upward as the header collapses. */}
      <Animated.View
        style={{ position: 'absolute', top: 0, left: 0, right: 0, opacity: bannerOpacity, transform: [{ translateY: bannerTop }] }}
      >
        {d.banner}
      </Animated.View>
      {/* Solid backdrop for the sticky block — fully transparent at rest and
          fades in as the banner disappears. Never touchable. */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: backdropHeight,
          opacity: t,
          backgroundColor: d.backdropColor,
          // Height follows blockTop + blockHeight; scaled from the top edge.
          transform: [
            { translateY: -backdropHeight / 2 },
            {
              scaleY: lerp(1, (d.collapsedBlockTop + d.blockHeight) / Math.max(1, backdropHeight)),
            },
            { translateY: backdropHeight / 2 },
          ],
        }}
      />
      {/* Sticky block, sliding as one unit; the shadow fades in as it pins. */}
      <Animated.View
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: d.blockHeight, transform: [{ translateY: blockTop }] }}
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            opacity: t,
            backgroundColor: d.backdropColor,
            shadowColor: '#000',
            shadowOpacity: 0.08,
            shadowRadius: 6,
            shadowOffset: { width: 0, height: 4 },
            elevation: 4,
          }}
        />
        <View style={{ flex: 1 }}>{d.stickyBlock}</View>
      </Animated.View>
    </Animated.View>
  );
}
