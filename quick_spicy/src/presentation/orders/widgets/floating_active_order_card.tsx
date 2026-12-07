import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, View, useWindowDimensions } from 'react-native';
import { Haptics } from '../../../core/utils/haptics';
import type { OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';

const AnimatedText = Animated.createAnimatedComponent(Text);

export interface FloatingActiveOrderCardProps {
  order: OrderModel;
  isCompact?: boolean;
}

export function FloatingActiveOrderCard({ order, isCompact = false }: FloatingActiveOrderCardProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const { width: screenWidth } = useWindowDimensions();

  // Entry: SlideTransition (Offset(0, 1) → 0, easeOutBack) + FadeTransition (easeIn), 400ms.
  const entry = useRef(new Animated.Value(0)).current;
  const [cardHeight, setCardHeight] = useState(80);
  useEffect(() => {
    if (__DEV__) console.log('[HOME] Widget inserted into UI');
    Animated.timing(entry, { toValue: 1, duration: 400, easing: Easing.linear, useNativeDriver: false }).start();
  }, [entry]);
  const slide = entry.interpolate({
    inputRange: Array.from({ length: 21 }, (_, i) => i / 20),
    outputRange: Array.from({ length: 21 }, (_, i) => 1 - Easing.out(Easing.back(1.70158))(i / 20)),
  });
  const fade = entry.interpolate({
    inputRange: Array.from({ length: 11 }, (_, i) => i / 10),
    outputRange: Array.from({ length: 11 }, (_, i) => Easing.in(Easing.ease)(i / 10)),
  });

  // AnimatedContainer / AnimatedDefaultTextStyle between compact and full (300ms, easeInOut).
  const compact = useRef(new Animated.Value(isCompact ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(compact, {
      toValue: isCompact ? 1 : 0,
      duration: 300,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: false,
    }).start();
  }, [isCompact, compact]);
  const lerp = (full: number, small: number) => compact.interpolate({ inputRange: [0, 1], outputRange: [full, small] });

  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : '#1E1E1E';
  const secondaryColor = isDark ? AppColors.textSecondaryDark : '#6B7280';
  const cardBg = isDark ? AppColors.cardDark : Colors.white;

  const etaText = order.etaLabel;

  // Responsive design dimensions
  const cardWidth = lerp(screenWidth - 32, 280.0);
  const iconContainerSize = lerp(42.0, 32.0);
  const iconSize = isCompact ? 16.0 : 22.0;
  const titleFontSize = lerp(14.0, 12.5);
  const statusFontSize = isCompact ? 11.5 : 12.5;
  const chipPaddingHorizontal = lerp(12.0, 8.0);
  const chipPaddingVertical = lerp(8.0, 5.0);
  const chipFontSize = isCompact ? 10.0 : 11.5;
  const spacingWidth = isCompact ? 8.0 : 12.0;
  const itemSpacingHeight = isCompact ? 0.0 : 2.0;
  const innerPaddingHorizontal = lerp(14.0, 10.0);
  const innerPaddingVertical = lerp(12.0, 8.0);

  return (
    <Animated.View
      onLayout={(e) => setCardHeight(e.nativeEvent.layout.height)}
      style={{
        alignItems: 'center',
        justifyContent: 'flex-end',
        opacity: fade,
        transform: [{ translateY: Animated.multiply(slide, cardHeight) }],
      }}
    >
      <Pressable
        onPress={() => {
          Haptics.medium();
          if (__DEV__) {
            console.log('[HOME] Widget clicked');
            console.log('[TRACKING] Tracking page opened');
          }
          void router.push(`/orders/track/${order.id}`);
        }}
        style={{ borderRadius: 24 }}
      >
        <Animated.View
          style={{
            width: cardWidth,
            paddingHorizontal: innerPaddingHorizontal,
            paddingVertical: innerPaddingVertical,
            backgroundColor: cardBg,
            borderRadius: 24,
            borderWidth: 1,
            borderColor: isDark ? AppColors.borderDark : palette.line('#E5E7EB'),
            shadowColor: '#000000',
            shadowOpacity: isDark ? 0.3 : 0.08,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 6 },
            elevation: 8,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          {/* Icon */}
          <Animated.View
            style={{
              width: iconContainerSize,
              height: iconContainerSize,
              borderRadius: 999,
              backgroundColor: AppColors.primaryAlpha(0.12),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon
              name={order.isOutForDelivery ? 'two_wheeler_rounded' : 'soup_kitchen_rounded'}
              color={AppColors.primary}
              size={iconSize}
            />
          </Animated.View>
          <View style={{ width: spacingWidth }} />

          {/* Restaurant & Status Column */}
          <View style={{ flex: 1 }}>
            <AnimatedText
              numberOfLines={1}
              style={{ fontSize: titleFontSize, fontWeight: '700', color: textColor, letterSpacing: -0.2 }}
            >
              {order.restaurantName.length > 0 ? order.restaurantName : 'Your order'}
            </AnimatedText>
            <View style={{ height: itemSpacingHeight }} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text
                numberOfLines={1}
                style={{ flexShrink: 1, fontSize: statusFontSize, fontWeight: '500', color: secondaryColor }}
              >
                {order.statusLabel}
              </Text>
              <View style={{ width: 4 }} />
              <Icon name="play_arrow_rounded" size={14} color={AppColors.primary} />
            </View>
          </View>

          <View style={{ width: 8 }} />

          {/* Green ETA Pill */}
          {etaText != null && etaText.length > 0 && (
            <Animated.View
              style={{
                maxWidth: 120,
                paddingHorizontal: chipPaddingHorizontal,
                paddingVertical: chipPaddingVertical,
                backgroundColor: palette.bg('#00B562'),
                borderRadius: 16,
                shadowColor: '#00B562',
                shadowOpacity: 0.25,
                shadowRadius: 3,
                shadowOffset: { width: 0, height: 2 },
                elevation: 3,
              }}
            >
              <Text
                numberOfLines={1}
                style={{ color: Colors.white, fontSize: chipFontSize, fontWeight: '700', letterSpacing: 0.2 }}
              >
                {order.compactEtaLabel ?? etaText}
              </Text>
            </Animated.View>
          )}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}
