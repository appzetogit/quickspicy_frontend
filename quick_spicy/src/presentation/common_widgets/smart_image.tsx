import React, { useState } from 'react';
import { PixelRatio, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Image, type ImageContentFit } from 'expo-image';
import { Icon } from '../../ui/Icon';
import { AppColors, usePalette } from '../branding/app_colors';
import { useAppTheme } from '../branding/app_theme';

export enum ImageCategory {
  restaurant = 'restaurant',
  food = 'food',
  category = 'category',
  brand = 'brand',
}

/** Flutter `BoxFit` names. */
export type BoxFit = 'cover' | 'contain' | 'fill' | 'fitWidth' | 'fitHeight' | 'none' | 'scaleDown';
/** Flutter `FilterQuality` names (RN: expo-image picks its own sampling). */
export type FilterQuality = 'none' | 'low' | 'medium' | 'high';

function contentFitFor(fit: BoxFit): ImageContentFit {
  switch (fit) {
    case 'cover':
      return 'cover';
    case 'contain':
    case 'fitWidth':
    case 'fitHeight':
      return 'contain';
    case 'fill':
      return 'fill';
    case 'none':
      return 'none';
    case 'scaleDown':
      return 'scale-down';
  }
}

/**
 * Bundled images, keyed by the Flutter asset path (`assets/images/x.webp`).
 * RN needs static requires, so an asset url is resolved through this map.
 */
const ASSETS: Record<string, number> = {
  'assets/images/bike.webp': require('../../../assets/images/bike.webp'),
  'assets/images/ic_hdfc.png': require('../../../assets/images/ic_hdfc.png'),
  'assets/images/ic_icici.png': require('../../../assets/images/ic_icici.png'),
  'assets/images/ic_mastercard.png': require('../../../assets/images/ic_mastercard.png'),
  'assets/images/ic_phonepe.png': require('../../../assets/images/ic_phonepe.png'),
  'assets/images/ic_rupay.png': require('../../../assets/images/ic_rupay.png'),
  'assets/images/ic_sbi.png': require('../../../assets/images/ic_sbi.png'),
  'assets/images/ic_upi.png': require('../../../assets/images/ic_upi.png'),
  'assets/images/ic_visa.png': require('../../../assets/images/ic_visa.png'),
  'assets/images/logo.png': require('../../../assets/images/logo_small.webp'),
  'assets/images/out_of_zone_bottom.webp': require('../../../assets/images/out_of_zone_bottom.webp'),
  'assets/images/out_of_zone_map.webp': require('../../../assets/images/out_of_zone_map.webp'),
};

export interface SmartImageProps {
  url: string;
  category: ImageCategory;
  fit?: BoxFit;
  width?: number;
  height?: number;
  filterQuality?: FilterQuality;
  /** RN extra: style for the outer box (e.g. borderRadius). */
  style?: StyleProp<ViewStyle>;
}

export function SmartImage({ url, category, fit = 'cover', width, height, style }: SmartImageProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const screen = useWindowDimensions().width;
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [noSmallCopy, setNoSmallCopy] = useState(false);

  // Unsized: fill the parent like an Image under tight constraints.
  const box: ViewStyle = {
    width: width !== undefined && Number.isFinite(width) ? width : '100%',
    height: height !== undefined && Number.isFinite(height) ? height : '100%',
  };

  const placeholder = () => (
    <View
      style={[box, { backgroundColor: AppColors.primaryTintStrong, alignItems: 'center', justifyContent: 'center' }, style]}
    >
      <Icon
        name={category === ImageCategory.food ? 'restaurant_rounded' : 'storefront_rounded'}
        color={AppColors.primaryAlpha(0.6)}
        size={width !== undefined && width < 40 ? width * 0.6 : 28}
      />
    </View>
  );

  if (url.length === 0 || failed) return placeholder();

  if (url.startsWith('http')) {
    // Decode at the size the image is drawn, never at full resolution: a
    // full-size photo decoded for a small card is what made scrolling stutter.
    const dpr = PixelRatio.get();
    const drawnWidth = width !== undefined && Number.isFinite(width) ? width : screen;
    const cacheWidth = Math.min(1600, Math.max(64, Math.round(drawnWidth * dpr)));
    const sized = width !== undefined && Number.isFinite(width);
    const src = noSmallCopy ? url : smallCopy(url, sized ? cacheWidth : 720);
    return (
      <View style={[box, { overflow: 'hidden' }, style]}>
        {!loaded && (
          <View
            style={[
              { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
              { backgroundColor: theme.isDark ? palette.bg('#242424') : palette.bg('#F2F2F2') },
            ]}
          />
        )}
        <Image
          source={{ uri: src, cacheKey: SmartImage.cacheKeyFor(src), width: cacheWidth }}
          style={{ width: '100%', height: '100%' }}
          contentFit={contentFitFor(fit)}
          cachePolicy="memory-disk"
          transition={200}
          onLoad={() => setLoaded(true)}
          onError={() => (src === url ? setFailed(true) : setNoSmallCopy(true))}
        />
      </View>
    );
  }

  // Inline data: URIs come from seeded placeholder records. They are not
  // assets and the app has no SVG renderer, so show the category placeholder
  // until a real image is uploaded through the admin panel.
  if (url.startsWith('data:')) return placeholder();

  const asset = ASSETS[url];
  if (asset === undefined) return placeholder();
  return (
    <View style={[box, { overflow: 'hidden' }, style]}>
      <Image
        source={asset}
        style={{ width: '100%', height: '100%' }}
        contentFit={contentFitFor(fit)}
        transition={{ duration: 150, effect: 'cross-dissolve', timing: 'ease-out' }}
        onError={() => setFailed(true)}
      />
    </View>
  );
}

/**
 * The server's smaller copy of one of our photos (360 or 720 px wide), about a
 * third of the download for a dish thumbnail. Anything drawn larger, or not
 * ours, keeps the original.
 */
function smallCopy(url: string, pixels: number): string {
  const size = pixels <= 400 ? 360 : pixels <= 800 ? 720 : 0;
  if (size === 0) return url;
  return url.replace(/^(https:\/\/[^/]+)\/uploads\/(.+\.(?:webp|png))$/i, `$1/uploads-${size}/$2`);
}

/**
 * The cache key for a network image: its address without the query string.
 *
 * Images come back as signed S3 links whose signature changes every 15
 * minutes. Keyed on the full link, each new signature looked like a new
 * image, so the app re-downloaded every photo it had already stored.
 */
SmartImage.cacheKeyFor = function cacheKeyFor(url: string): string {
  const q = url.indexOf('?');
  return q === -1 ? url : url.substring(0, q);
};
