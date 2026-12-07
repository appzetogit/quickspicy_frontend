import React from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Ellipse, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Haptics } from '../../../core/utils/haptics';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { RouteNames } from '../../navigation/route_names';
import { router } from '../../../ui/router';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { useWatch } from '../../../core/state/riverpod';
import type { CategoryModel } from '../../../data/models/category_model';
import { homeViewModelProvider } from '../../home/viewmodels/home_viewmodel';
import { offersProvider } from '../../offers/viewmodels/offers_viewmodel';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { h, r, sp, sw, w } from '../../../ui/screen_util';

export function EmptyCartView() {
  // The first four of the admin's categories; the section hides when there are none.
  const popularCategories: CategoryModel[] = (useWatch(homeViewModelProvider).categories.value ?? []).slice(0, 4);
  const hasOffers = (useWatch(offersProvider).valueOrNull ?? []).length > 0;
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : '#0F172A';
  const secondaryColor = isDark ? '#94A3B8' : '#64748B';

  const illustrationW = screenW - 2 * w(20);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: isDark ? palette.bg('#121212') : palette.bg('#FAFAFA'),
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}
    >
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: w(20), paddingVertical: h(16), alignItems: 'center' }}
      >
        <View style={{ height: h(20) }} />

        {/* 1. Custom Basket Artwork & Glow */}
        <View style={{ height: h(200), alignSelf: 'stretch' }}>
          <BasketIllustration width={illustrationW} height={h(200)} />
        </View>

        <View style={{ height: h(24) }} />

        {/* 2. Title */}
        <Text
          style={{ fontSize: sp(22), fontWeight: '800', color: textColor, letterSpacing: -0.3, textAlign: 'center' }}
        >
          Your cart is empty
        </Text>

        <View style={{ height: h(8) }} />

        {/* 3. Subtitle */}
        <Text
          style={{
            fontSize: sp(13.5),
            color: secondaryColor,
            fontWeight: '500',
            lineHeight: sp(13.5) * 1.35,
            textAlign: 'center',
          }}
        >
          {"Looks like you haven't added anything\nto your cart yet."}
        </Text>

        <View style={{ height: h(24) }} />

        {/* 4. Start Shopping CTA Button */}
        <Pressable
          onPress={() => {
            Haptics.medium();
            router.go(RouteNames.home);
          }}
          style={{
            width: w(240),
            height: h(48),
            backgroundColor: AppColors.primary,
            borderRadius: r(14),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: sp(15), fontWeight: '700', color: Colors.white }}>Start Shopping</Text>
        </Pressable>

        <View style={{ height: h(32) }} />

        {/* 5. Explore Popular Categories — the backend's categories; hidden when there are none */}
        {popularCategories.length > 0 && (<>
        <View style={{ alignSelf: 'stretch' }}>
          <Text style={{ fontSize: sp(15), fontWeight: '700', color: textColor }}>Explore popular categories</Text>
        </View>

        <View style={{ height: h(14) }} />

        <View style={{ flexDirection: 'row', justifyContent: 'flex-start', alignSelf: 'stretch', gap: w(12) }}>
          {popularCategories.map((c) => (
            <CategoryCard key={c.id} title={c.name} imageUrl={c.imageUrl} isDark={isDark} />
          ))}
        </View>
        </>)}

        <View style={{ height: h(20) }} />

        {/* 6. Offers card: only when there are live offers to show. */}
        {hasOffers && (
        <Pressable
          onPress={() => {
            Haptics.medium();
            router.go(RouteNames.allOffers);
          }}
          style={{ alignSelf: 'stretch' }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: w(14),
              paddingVertical: h(12),
              backgroundColor: isDark ? AppColors.primaryTintDark : palette.bg(AppColors.primaryTint),
              borderRadius: r(16),
              borderWidth: 1,
              borderColor: isDark ? AppColors.primaryTintDarkStrong : palette.bg(AppColors.primaryTintStrong),
            }}
          >
            <View
              style={{
                width: r(38),
                height: r(38),
                borderRadius: r(19),
                backgroundColor: isDark ? AppColors.primaryTintDarkStrong : palette.bg(AppColors.primaryTintStrong),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="percent_rounded" size={sp(18)} color={AppColors.primary} />
            </View>
            <View style={{ width: w(12) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: sp(13.5), fontWeight: '700', color: textColor }}>Exclusive offers!</Text>
              <View style={{ height: h(2) }} />
              <Text style={{ fontSize: sp(11.5), color: secondaryColor, fontWeight: '500' }}>
                Grab the best deals and save more.
              </Text>
            </View>
            <Icon name="chevron_right_rounded" size={sp(20)} color={AppColors.primary} />
          </View>
        </Pressable>
        )}

        <View style={{ height: h(20) }} />
      </ScrollView>
    </View>
  );
}

function CategoryCard({ title, imageUrl, isDark }: { title: string; imageUrl: string; isDark: boolean }) {
  const palette = usePalette();
  const itemWidth = (sw() - w(40) - w(36)) / 4;

  return (
    <Pressable
      onPress={() => {
        Haptics.light();
        void router.push(`${RouteNames.search}?q=${encodeURIComponent(title)}`);
      }}
    >
      <View
        style={[
          {
            width: itemWidth,
            paddingVertical: h(12),
            alignItems: 'center',
            backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
            borderRadius: r(16),
            borderWidth: 1,
            borderColor: isDark ? withAlpha(palette.line(Colors.white), 0.08) : '#F1F5F9',
          },
          isDark
            ? null
            : {
                shadowColor: '#000',
                shadowOpacity: 0.03,
                shadowRadius: 5,
                shadowOffset: { width: 0, height: 4 },
                elevation: 5,
              },
        ]}
      >
        <View
          style={{
            width: r(44),
            height: r(44),
            borderRadius: r(22),
            overflow: 'hidden',
          }}
        >
          <SmartImage url={imageUrl} category={ImageCategory.category} width={r(44)} height={r(44)} />
        </View>
        <View style={{ height: h(8) }} />
        <Text
          numberOfLines={1}
          style={{
            fontSize: sp(11.5),
            fontWeight: '600',
            color: isDark ? Colors.white : palette.fg('#0F172A'),
            textAlign: 'center',
          }}
        >
          {title}
        </Text>
      </View>
    </Pressable>
  );
}

/** Port of _BasketIllustrationPainter (CustomPainter → react-native-svg). */
function BasketIllustration({ width, height }: { width: number; height: number }) {
  const cx = width / 2;
  const cy = height / 2 + 5;

  // Basket Main Body (RRect with distinct corners).
  const L = cx - 52;
  const T = cy - 5;
  const R = cx + 52;
  const B = cy + 34;
  const body =
    `M ${L + 6} ${T} H ${R - 6} A 6 6 0 0 1 ${R} ${T + 6} V ${B - 16} ` +
    `A 16 16 0 0 1 ${R - 16} ${B} H ${L + 16} A 16 16 0 0 1 ${L} ${B - 16} V ${T + 6} A 6 6 0 0 1 ${L + 6} ${T} Z`;

  const sparkle =
    `M ${cx + 52} ${cy - 62} Q ${cx + 52} ${cy - 57} ${cx + 57} ${cy - 57} ` +
    `Q ${cx + 52} ${cy - 57} ${cx + 52} ${cy - 52} ` +
    `Q ${cx + 52} ${cy - 57} ${cx + 47} ${cy - 57} ` +
    `Q ${cx + 52} ${cy - 57} ${cx + 52} ${cy - 62}`;

  return (
    <Svg width={width} height={height}>
      <Defs>
        <RadialGradient id="glow" cx={cx} cy={cy} r={90} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={AppColors.primaryTint} stopOpacity={1} />
          <Stop offset="0.65" stopColor={AppColors.primaryTint} stopOpacity={0.7} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0} />
        </RadialGradient>
        {/* RN: MaskFilter.blur(6) approximated by a soft radial fade. */}
        <RadialGradient id="shadow" cx={cx} cy={cy + 38} rx={65 + 6} ry={7 + 6} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#000000" stopOpacity={0.08} />
          <Stop offset="0.6" stopColor="#000000" stopOpacity={0.06} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0} />
        </RadialGradient>
      </Defs>

      {/* 1. Soft Circular Background Glow */}
      <Circle cx={cx} cy={cy} r={90} fill="url(#glow)" />

      {/* Small ambient circle top-left */}
      <Circle cx={cx - 55} cy={cy - 60} r={4} stroke={AppColors.primarySoft} strokeWidth={1.5} fill="none" />

      {/* Sparkle top-right */}
      <Path d={sparkle} stroke={AppColors.primarySoft} strokeWidth={1.5} fill="none" />

      {/* Radiating sunburst lines top */}
      <Line x1={cx - 18} y1={cy - 65} x2={cx - 10} y2={cy - 55} stroke={AppColors.primary} strokeWidth={2} strokeLinecap="round" />
      <Line x1={cx} y1={cy - 68} x2={cx} y2={cy - 56} stroke={AppColors.primary} strokeWidth={2} strokeLinecap="round" />
      <Line x1={cx + 18} y1={cy - 65} x2={cx + 10} y2={cy - 55} stroke={AppColors.primary} strokeWidth={2} strokeLinecap="round" />

      {/* Ground Shadow */}
      <Ellipse cx={cx} cy={cy + 38} rx={65 + 6} ry={7 + 6} fill="url(#shadow)" />

      {/* Basket Handles (Dual Leaning Handles) */}
      <Line x1={cx - 40} y1={cy - 2} x2={cx - 20} y2={cy - 40} stroke="#2C3E50" strokeWidth={4.5} strokeLinecap="round" />
      <Line x1={cx + 40} y1={cy - 2} x2={cx + 20} y2={cy - 40} stroke="#2C3E50" strokeWidth={4.5} strokeLinecap="round" />

      {/* Basket Main Body */}
      <Path d={body} fill={AppColors.primary} />

      {/* Top Rim Bar */}
      <Rect x={cx - 58} y={cy - 12} width={116} height={10} rx={5} ry={5} fill={AppColors.primaryLight} />

      {/* Basket Front Slots (5 Vertical Slits) */}
      {[-2, -1, 0, 1, 2].map((i) => {
        const slotX = cx + i * 13.5;
        return (
          <Rect
            key={i}
            x={slotX - 2.2}
            y={cy + 3}
            width={4.4}
            height={22}
            rx={2.2}
            ry={2.2}
            fill={withAlpha(Colors.white, 0.95)}
          />
        );
      })}
    </Svg>
  );
}
