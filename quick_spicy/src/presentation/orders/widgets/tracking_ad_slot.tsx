import React, { useEffect, useRef, useState } from 'react';
import { Image, View } from 'react-native';
import {
  BannerAd,
  BannerAdSize,
  NativeAd,
  NativeAdView,
  NativeAsset,
  NativeAssetType,
  NativeMediaAspectRatio,
  NativeMediaView,
} from 'react-native-google-mobile-ads';
import { AppConstants } from '../../../core/constants/app_constants';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';

/** Which kind of ad a tracking-page slot shows. */
export enum TrackingAdKind {
  /** A 300x250 banner (image or video creatives). */
  banner = 'banner',

  /** A native ad with a media view, which plays video creatives inline. */
  nativeVideo = 'nativeVideo',
}

/** AdSize.mediumRectangle */
const MEDIUM_RECTANGLE = { width: 300, height: 250 };

/**
 * One "Sponsored" ad slot on the order tracking page (AdMob; Meta via
 * mediation). Takes no space until an ad has loaded, and none at all if it
 * fails -- an empty grey box would read as a broken page.
 */
/** Google's sample publisher: its units only ever serve test ads. */
const isTestUnit = (id: string) => id.length === 0 || id.startsWith('ca-app-pub-3940256099942544/');

/** Ads run only with real AdMob units set at build time; never Google's test ads in front of customers. */
export function TrackingAdSlot({ kind }: { kind: TrackingAdKind }) {
  if (isTestUnit(kind === TrackingAdKind.banner ? AppConstants.admobBannerId : AppConstants.admobNativeId)) return null;
  return <TrackingAdSlotLive kind={kind} />;
}

function TrackingAdSlotLive({ kind }: { kind: TrackingAdKind }) {
  const palette = usePalette();
  const [loaded, setLoaded] = useState(false);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [native, setNative] = useState<NativeAd | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    let ad: NativeAd | null = null;
    if (kind === TrackingAdKind.nativeVideo) {
      NativeAd.createForAdRequest(AppConstants.admobNativeId, {
        startVideoMuted: true,
        aspectRatio: NativeMediaAspectRatio.LANDSCAPE,
      })
        .then((n) => {
          ad = n;
          if (!mounted.current) {
            n.destroy();
            return;
          }
          setNative(n);
          setLoaded(true);
        })
        .catch((error: any) => {
          console.log(`[ADS] native failed: ${error?.code} ${error?.message}`);
          if (mounted.current) setNative(null);
        });
    }
    return () => {
      mounted.current = false;
      ad?.destroy();
    };
  }, [kind]);

  const sponsored = (
    <>
      <Text style={{ fontSize: 11, fontWeight: '700', color: palette.fg('#94A3B8') }}>Sponsored</Text>
      <View style={{ height: 6 }} />
    </>
  );

  if (kind === TrackingAdKind.banner) {
    if (bannerFailed) return null;
    // RN: a banner only loads while mounted, so it sits out of the layout
    // (absolute, invisible) until it has an ad, then takes its place.
    return (
      <View
        style={loaded ? { paddingVertical: 8 } : { position: 'absolute', opacity: 0, left: 0, top: 0 }}
        pointerEvents={loaded ? 'auto' : 'none'}
      >
        {loaded && sponsored}
        <View style={{ alignItems: 'center' }}>
          <View style={{ width: MEDIUM_RECTANGLE.width, height: MEDIUM_RECTANGLE.height }}>
            <BannerAd
              unitId={AppConstants.admobBannerId}
              size={BannerAdSize.MEDIUM_RECTANGLE}
              onAdLoaded={() => mounted.current && setLoaded(true)}
              onAdFailedToLoad={(error: any) => {
                console.log(`[ADS] banner failed: ${error?.code} ${error?.message}`);
                if (mounted.current) setBannerFailed(true);
              }}
            />
          </View>
        </View>
      </View>
    );
  }

  if (!loaded || native == null) return null;

  return (
    <View style={{ paddingVertical: 8 }}>
      {sponsored}
      <View style={{ alignItems: 'center' }}>
        <View style={{ width: '100%', minHeight: 320, maxHeight: 360 }}>
          <NativeMediumTemplate ad={native} />
        </View>
      </View>
    </View>
  );
}

/**
 * NativeTemplateStyle(templateType: medium, cornerRadius: 12, CTA white bold 14
 * on primary) — Google's medium template laid out with the RN native-ad views.
 */
function NativeMediumTemplate({ ad }: { ad: NativeAd }) {
  return (
    <NativeAdView
      nativeAd={ad}
      style={{ backgroundColor: Colors.white, borderRadius: 12, overflow: 'hidden', padding: 8 }}
    >
      <NativeMediaView resizeMode="cover" style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 4 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 8 }}>
        {ad.icon != null && (
          <NativeAsset assetType={NativeAssetType.ICON}>
            <Image source={{ uri: ad.icon.url }} style={{ width: 40, height: 40, borderRadius: 4 }} />
          </NativeAsset>
        )}
        <View style={{ flex: 1, paddingLeft: ad.icon != null ? 8 : 0 }}>
          <NativeAsset assetType={NativeAssetType.HEADLINE}>
            <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '700', color: '#202124' }}>
              {ad.headline}
            </Text>
          </NativeAsset>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 2 }}>
            <View style={{ backgroundColor: '#FFCC66', borderRadius: 2, paddingHorizontal: 3, marginRight: 6 }}>
              <Text style={{ fontSize: 10, fontWeight: '700', color: Colors.white }}>Ad</Text>
            </View>
            {ad.advertiser != null && (
              <NativeAsset assetType={NativeAssetType.ADVERTISER}>
                <Text numberOfLines={1} style={{ fontSize: 12, color: '#5F6368' }}>
                  {ad.advertiser}
                </Text>
              </NativeAsset>
            )}
          </View>
        </View>
      </View>
      {ad.body.length > 0 && (
        <NativeAsset assetType={NativeAssetType.BODY}>
          <Text numberOfLines={2} style={{ fontSize: 13, color: '#5F6368', paddingTop: 6 }}>
            {ad.body}
          </Text>
        </NativeAsset>
      )}
      <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
        <Text
          style={{
            marginTop: 8,
            height: 40,
            lineHeight: 40,
            textAlign: 'center',
            borderRadius: 6,
            overflow: 'hidden',
            backgroundColor: AppColors.primary,
            color: Colors.white,
            fontSize: 14,
            fontWeight: '700',
          }}
        >
          {ad.callToAction}
        </Text>
      </NativeAsset>
    </NativeAdView>
  );
}
