import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView, type VideoThumbnail } from 'expo-video';
import { NavigationContext } from '@react-navigation/native';
import { Haptics } from '../../../core/utils/haptics';
import type { PromoBannerModel } from '../../../data/models/promo_banner_model';
import { AppColors, lerpColor, usePalette } from '../../branding/app_colors';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { RouteNames } from '../../navigation/route_names';
import { router } from '../../../ui/router';
import { h, r, w } from '../../../ui/screen_util';

/** Flutter BoxShadow(black @ alpha, blurRadius, offset(0, dy)). */
function shadow(alpha: number, blurRadius: number, dy: number): ViewStyle {
  return Platform.select<ViewStyle>({
    ios: { shadowColor: '#000000', shadowOpacity: alpha, shadowRadius: blurRadius / 2, shadowOffset: { width: 0, height: dy } },
    default: { elevation: blurRadius / 2, shadowColor: '#000000' },
  });
}


export interface PromoBannerCarouselProps {
  banners?: PromoBannerModel[];
  /**
   * Per-banner tap handler. Defaults to always opening All Offers — the hero
   * carousel's long-standing behaviour. Pass this to instead honour each
   * banner's own `ctaLink` (see [PromoBannerModel.destination]).
   */
  onBannerTap?: (banner: PromoBannerModel) => void;
  /**
   * Shrinks the strip for a secondary carousel (e.g. offer banners) so it
   * doesn't compete with the hero carousel above it for attention.
   */
  compact?: boolean;
  /**
   * Whether the strip auto-rotates on a timer. Off for carousels that should
   * only move on a user swipe (e.g. offer banners).
   */
  autoScroll?: boolean;
  /** One banner per page, edge to edge, in a 3.39:1 strip (16:6 art cropped top and bottom). */
  fullWidth?: boolean;
  /** Width:height of a full-width banner; defaults to 3.39. */
  aspect?: number;
  /**
   * Edge to edge at this exact height, square-cornered and without a shadow,
   * with the dots drawn over the banner [dotsBottom] above its bottom edge —
   * for a banner that is the whole header.
   */
  bleedHeight?: number;
  dotsBottom?: number;
  /**
   * With [bleedHeight]: banners shown whole instead of cropped to the header.
   * The 16:9 picture sits [wholeBottom] above the bottom edge and a blurred
   * copy of it fills the rest.
   */
  showWhole?: (banner: PromoBannerModel) => boolean;
  wholeBottom?: number;
}

const _rotateEvery = 4000;
/**
 * Banner artwork ratio — 5:3.
 *
 * Upload banners at this ratio (e.g. 1000×600 for hero, 500×300 for the
 * compact deal strip) and they fill the card edge to edge with nothing
 * trimmed.
 */
const _bannerAspect = 5 / 3;
const _virtualMultiplier = 1000;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Ultra-polished promotional banner carousel displaying high-resolution
 * admin-uploaded network banners and crisp fallback cards without image distortion.
 */
export function PromoBannerCarousel({
  banners = [],
  onBannerTap,
  compact = false,
  autoScroll = true,
  fullWidth = false,
  aspect = 3.39,
  bleedHeight,
  dotsBottom = 12,
  showWhole,
  wholeBottom = 0,
}: PromoBannerCarouselProps) {
  const palette = usePalette();
  const bleed = bleedHeight != null;
  const viewportFraction = fullWidth || bleed ? 1 : compact ? 0.41 : 0.88;
  const realCount = banners.length;

  const [availableWidth, setAvailableWidth] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const listRef = useRef<FlatList<number>>(null);
  const userInteracting = useRef(false);
  const initialPage = realCount > 1 ? realCount * _virtualMultiplier : 0;
  const pageRef = useRef(initialPage);
  // PageController's initialPage is fixed at creation time.
  const initialPageRef = useRef(initialPage);

  const cardWidth = availableWidth * viewportFraction;

  // Moves one page on. Mid-swipe it tries again shortly instead of dropping
  // the turn: a dropped turn after a video's end used to stall the strip.
  const next = useCallback(() => {
    if (!listRef.current || cardWidth <= 0) return;
    if (userInteracting.current) {
      setTimeout(() => nextRef.current(), 1000);
      return;
    }
    listRef.current.scrollToOffset({ offset: (pageRef.current + 1) * cardWidth, animated: true });
  }, [cardWidth]);
  const nextRef = useRef(next);
  nextRef.current = next;

  // Video plays only while this page is in front: not under another screen.
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState(navigation?.isFocused() ?? true);
  useEffect(() => {
    if (navigation == null) return;
    const a = navigation.addListener('focus', () => setFocused(true));
    const b = navigation.addListener('blur', () => setFocused(false));
    return () => {
      a();
      b();
    };
  }, [navigation]);

  // One timer per page shown, so a re-render of the home screen cannot keep
  // restarting it. A picture moves on after [_rotateEvery]; a video moves on
  // when it has played to the end (see BannerVideo's onEnd).
  const currentIsVideo = realCount > 0 && !!banners[currentIndex % realCount]?.videoUrl;
  useEffect(() => {
    if (!autoScroll || realCount <= 1 || !focused || currentIsVideo) return;
    const t = setTimeout(() => nextRef.current(), _rotateEvery);
    return () => clearTimeout(t);
  }, [autoScroll, realCount, focused, currentIsVideo, currentIndex, cardWidth]);

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (cardWidth <= 0 || realCount === 0) return;
      const page = Math.round(e.nativeEvent.contentOffset.x / cardWidth);
      if (page !== pageRef.current) {
        pageRef.current = page;
        setCurrentIndex(page % realCount);
      }
    },
    [cardWidth, realCount],
  );

  // Nothing to page through: draw nothing rather than index an empty list.
  if (realCount === 0) return null;

  const stripHeight = bleed
    ? bleedHeight
    : compact
    ? clamp(cardWidth / _bannerAspect, 90.0, 115.0)
    : fullWidth
      ? cardWidth / aspect
      : clamp(cardWidth / _bannerAspect, 150.0, 230.0);

  const itemCount = realCount > 1 ? realCount * _virtualMultiplier * 2 : 1;
  const data = Array.from({ length: itemCount }, (_, i) => i);

  return (
    <View onLayout={(e) => setAvailableWidth(e.nativeEvent.layout.width)}>
      {availableWidth > 0 && (
        <View style={{ height: stripHeight }}>
          <FlatList
            ref={listRef}
            horizontal
            data={data}
            keyExtractor={(i) => String(i)}
            showsHorizontalScrollIndicator={false}
            snapToInterval={cardWidth}
            snapToAlignment="start"
            decelerationRate="fast"
            disableIntervalMomentum
            initialScrollIndex={initialPageRef.current}
            // Re-renders the slides when the page in front changes, so only its video plays.
            extraData={`${currentIndex}-${focused}`}
            getItemLayout={(_, index) => ({ length: cardWidth, offset: cardWidth * index, index })}
            initialNumToRender={4}
            windowSize={5}
            onScroll={onScroll}
            scrollEventThrottle={16}
            onScrollBeginDrag={() => (userInteracting.current = true)}
            onMomentumScrollEnd={() => (userInteracting.current = false)}
            onScrollEndDrag={() => {
              // A drag that ends without a fling has no momentum phase.
              setTimeout(() => (userInteracting.current = false), 400);
            }}
            renderItem={({ item: pageIndex }) => {
              const realIndex = pageIndex % realCount;
              return (
                <View
                  style={{
                    width: cardWidth,
                    height: stripHeight,
                    paddingLeft: fullWidth || bleed || realIndex === 0 ? 0 : w(4),
                    paddingRight: fullWidth || bleed ? 0 : w(6),
                  }}
                >
                  <Pressable
                    style={{ flex: 1 }}
                    onPress={() => {
                      Haptics.light();
                      const banner = banners[realIndex];
                      if (onBannerTap != null) {
                        onBannerTap(banner);
                      } else {
                        router.go(RouteNames.allOffers);
                      }
                    }}
                  >
                    {/* `cover` so the card always reads as a filled rectangle,
                        with no letterbox bands. */}
                    <View style={[{ flex: 1, borderRadius: bleed ? 0 : r(18), backgroundColor: palette.bg('#F1F5F9') }, bleed ? null : shadow(0.08, 12, 4)]}>
                      <View
                        style={{
                          flex: 1,
                          borderRadius: bleed ? 0 : r(18),
                          overflow: 'hidden',
                          backgroundColor: palette.bg('#F1F5F9'),
                        }}
                      >
                        {banners[realIndex].videoUrl ? (
                          <BannerVideo
                            banner={banners[realIndex]}
                            playing={focused && pageIndex === pageRef.current}
                            loop={!autoScroll || realCount <= 1}
                            onEnd={next}
                          />
                        ) : bleed && showWhole?.(banners[realIndex]) ? (
                          <>
                            <Image
                              source={{
                                uri: banners[realIndex].imageUrl,
                                cacheKey: SmartImage.cacheKeyFor(banners[realIndex].imageUrl),
                              }}
                              style={{ flex: 1 }}
                              contentFit="cover"
                              contentPosition="top"
                              blurRadius={25}
                              cachePolicy="memory-disk"
                            />
                            <View style={{ position: 'absolute', left: 0, right: 0, bottom: wholeBottom }}>
                              <SmartImage
                                url={banners[realIndex].imageUrl}
                                category={ImageCategory.restaurant}
                                fit="contain"
                                width={cardWidth}
                                height={(cardWidth * 9) / 16}
                              />
                            </View>
                          </>
                        ) : (
                          <SmartImage url={banners[realIndex].imageUrl} category={ImageCategory.restaurant} />
                        )}
                      </View>
                    </View>
                  </Pressable>
                </View>
              );
            }}
          />
        </View>
      )}

      {!bleed && <View style={{ height: h(6) }} />}

      {/* Page Indicator Dots below — or over the banner when it bleeds */}
      <View
        pointerEvents="none"
        style={[
          { flexDirection: 'row', justifyContent: 'center' },
          bleed ? { position: 'absolute', left: 0, right: 0, bottom: dotsBottom } : null,
        ]}
      >
        {Array.from({ length: realCount }, (_, index) => (
          <IndicatorDot
            key={index}
            selected={currentIndex === index}
            activeColor={AppColors.primary}
            inactiveColor={palette.bg('#CBD5E1')}
          />
        ))}
      </View>
    </View>
  );
}

/**
 * An admin's video banner: muted, filling the slide, its poster (if any)
 * shown until the clip starts. Plays only while it is the page in front.
 */
function BannerVideo({
  banner,
  playing,
  loop,
  onEnd,
}: {
  banner: PromoBannerModel;
  playing: boolean;
  loop: boolean;
  onEnd: () => void;
}) {
  const [started, setStarted] = useState(false);
  // No poster from the admin: the clip's first frame stands in, so the slide
  // is never empty while the clip loads or sits beside the one playing.
  const [frame, setFrame] = useState<VideoThumbnail | null>(null);
  const player = useVideoPlayer(banner.videoUrl, (p) => {
    p.muted = true;
    p.loop = loop;
  });
  useEffect(() => {
    if (banner.imageUrl.length > 0) return;
    let live = true;
    player
      .generateThumbnailsAsync(0.1)
      .then((t) => live && t[0] && setFrame(t[0]))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [player, banner.imageUrl]);
  useEffect(() => {
    player.loop = loop;
  }, [player, loop]);
  useEffect(() => {
    if (playing) player.play();
    else player.pause();
  }, [player, playing]);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  // Not player.loop: reading it off the main thread throws on Android
  // (expo-video 2.0.6), which killed every listener below.
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const ended = useRef(false);
  useEffect(() => {
    if (playing) ended.current = false;
  }, [playing]);
  useEffect(() => {
    // Reported once per play-through. timeUpdate is a back-up for players
    // that stop on the last frame without sending playToEnd.
    const finish = () => {
      if (loopRef.current || ended.current) return;
      ended.current = true;
      player.pause();
      player.currentTime = 0;
      onEndRef.current();
    };
    player.timeUpdateEventInterval = 0.5;
    const a = player.addListener('playingChange', ({ isPlaying }) => isPlaying && setStarted(true));
    const b = player.addListener('playToEnd', finish);
    const c = player.addListener('timeUpdate', ({ currentTime }) => {
      const d = player.duration;
      if (d > 1 && currentTime >= d - 0.35) finish();
    });
    // A clip that cannot load must not hold the strip on its page.
    const e = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') setTimeout(finish, 3000);
    });
    return () => {
      a.remove();
      b.remove();
      c.remove();
      e.remove();
    };
  }, [player]);
  return (
    <View style={{ flex: 1, backgroundColor: '#2A1B3D' }}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} allowsFullscreen={false} />
      {!started && banner.imageUrl.length > 0 && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <SmartImage url={banner.imageUrl} category={ImageCategory.restaurant} />
        </View>
      )}
      {!started && banner.imageUrl.length === 0 && frame != null && (
        <Image source={frame} contentFit="cover" style={StyleSheet.absoluteFill} pointerEvents="none" />
      )}
    </View>
  );
}

/** AnimatedContainer(250ms) dot: width 8.w → 18.w and color when selected. */
function IndicatorDot({
  selected,
  activeColor,
  inactiveColor,
}: {
  selected: boolean;
  activeColor: string;
  inactiveColor: string;
}) {
  const t = useRef(new Animated.Value(selected ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(t, {
      toValue: selected ? 1 : 0,
      duration: 250,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [selected, t]);
  return (
    <Animated.View
      style={{
        marginHorizontal: w(4),
        width: t.interpolate({ inputRange: [0, 1], outputRange: [w(8), w(18)] }),
        height: h(8),
        borderRadius: r(4),
        backgroundColor: t.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: [inactiveColor, lerpColor(inactiveColor, activeColor, 0.5), activeColor],
        }),
      }}
    />
  );
}
