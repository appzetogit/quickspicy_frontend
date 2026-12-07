import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Icon } from '../../../ui/Icon';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';

const _videoExtensions = ['.mp4', '.mov', '.webm', '.m4v'];

export interface DishMediaCarouselProps {
  media: string[];
  height?: number;
}

/**
 * The dish's media gallery — every image the kitchen uploaded, swipeable.
 *
 * GIFs need nothing special: the image pipeline animates them. A video is
 * recognised by its file extension, because the backend has no separate video
 * field — a clip can only arrive as another entry in `images`.
 */
export function DishMediaCarousel({ media, height = 200 }: DishMediaCarouselProps) {
  const palette = usePalette();
  const [index, setIndex] = useState(0);
  const [width, setWidth] = useState(0);
  const win = useWindowDimensions();

  if (media.length === 0) {
    // width: double.infinity
    return <SmartImage url="" category={ImageCategory.food} width={width || win.width} height={height} fit="cover" />;
  }

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width <= 0) return;
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index) setIndex(i);
  };

  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <FlatList
          data={media}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(_, i) => String(i)}
          onMomentumScrollEnd={onScrollEnd}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          renderItem={({ item: url }) => (
            <View style={{ width, height }}>
              {DishMediaCarousel.isVideo(url) ? (
                <DishVideo url={url} width={width} height={height} />
              ) : (
                <SmartImage url={url} category={ImageCategory.food} width={width} height={height} fit="cover" />
              )}
            </View>
          )}
        />
      )}

      {/* Page dots. A single item needs no indicator. */}
      {media.length > 1 && (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', bottom: 10, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center' }}
        >
          {media.map((_, i) => (
            <Dot
              key={i}
              active={i === index}
              inactiveColor={withAlpha(palette.bg(Colors.white), 0.7)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

DishMediaCarousel.isVideo = (url: string): boolean => {
  // Uri.tryParse(url).path: drop the scheme/host, query and fragment.
  let path = url.split('#')[0].split('?')[0];
  const m = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/]*(\/.*)?$/.exec(path);
  if (m) path = m[1] ?? '';
  const lower = path.toLowerCase();
  return _videoExtensions.some((ext) => lower.endsWith(ext));
};

function Dot({ active, inactiveColor }: { active: boolean; inactiveColor: string }) {
  const style = useAnimatedStyle(() => ({
    width: withTiming(active ? 16 : 6, { duration: 200 }),
    backgroundColor: withTiming(active ? AppColors.primary : inactiveColor, { duration: 200 }),
  }));
  return <Animated.View style={[{ marginHorizontal: 3, height: 6, borderRadius: 3 }, style]} />;
}

/**
 * A muted, looping clip. Muted and looping because this sits inside a product
 * sheet — sound would fire unprompted while the customer is reading.
 */
function DishVideo({ url, width, height }: { url: string; width: number; height: number }) {
  const palette = usePalette();
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const mounted = useRef(true);

  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.muted = true;
    p.volume = 0;
    p.play();
  });

  useEffect(() => {
    mounted.current = true;
    const s1 = player.addListener('statusChange', ({ status }) => {
      if (!mounted.current) return;
      if (status === 'readyToPlay') setReady(true);
      // A clip that will not load falls back to the placeholder rather than
      // leaving a black rectangle in the gallery.
      if (status === 'error') setFailed(true);
    });
    const s2 = player.addListener('playingChange', ({ isPlaying: playing }) => {
      if (mounted.current) setIsPlaying(playing);
    });
    return () => {
      mounted.current = false;
      s1.remove();
      s2.remove();
    };
  }, [player]);

  if (failed) {
    return <SmartImage url="" category={ImageCategory.food} width={width} height={height} fit="cover" />;
  }

  return (
    <Pressable
      style={StyleSheet.absoluteFill}
      disabled={!ready}
      onPress={() => (player.playing ? player.pause() : player.play())}
    >
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
        allowsFullscreen={false}
      />
      {!ready && (
        // Loading placeholder: context.bg(0xFFF1F5F9) with a 22px spinner.
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: palette.bg('#F1F5F9'), alignItems: 'center', justifyContent: 'center' },
          ]}
        >
          <ActivityIndicator size={22} color={AppColors.primary} />
        </View>
      )}
      {ready && !isPlaying && (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
          <Icon name="play_circle_fill_rounded" size={52} color={Colors.white70} />
        </View>
      )}
    </Pressable>
  );
}
