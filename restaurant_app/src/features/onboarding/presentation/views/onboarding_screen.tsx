import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions, type TextStyle } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { useProviderRef } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../config/theme/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { tokenStorageProvider } from '../../../../core/providers/core_providers';

export function OnboardingScreen() {
  const theme = useAppTheme();
  const ref = useProviderRef();
  const { width, height } = useWindowDimensions();
  const pageController = useRef<ScrollView>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [isButtonAnimating, setIsButtonAnimating] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const onSurface = theme.colorScheme.onSurface;
  const primary = theme.colorScheme.primary;
  const bg = theme.scaffoldBackgroundColor;
  const isDark = theme.isDark;

  // RN: ScrollView.scrollTo animates with the platform's own curve (~300ms ease-in-out).
  const nextPage = () => {
    if (currentPage < 2) {
      pageController.current?.scrollTo({ x: (currentPage + 1) * width, animated: true });
    } else {
      router.go('/login');
    }
  };

  const handleStartTap = async () => {
    if (isButtonAnimating) return;
    setIsButtonAnimating(true);

    await new Promise((r) => setTimeout(r, 300));

    nextPage();

    await new Promise((r) => setTimeout(r, 400));
    if (mountedRef.current) {
      setIsButtonAnimating(false);
    }
  };

  const headline: TextStyle = { ...theme.textTheme.displaySmall, fontWeight: '800', color: onSurface };
  const body: TextStyle = {
    ...theme.textTheme.bodyMedium,
    fontSize: 15,
    color: withAlpha(onSurface, 0.6),
    textAlign: 'center',
  };

  const fadedImage = (source: number) => (
    <View style={{ height: height * 0.55, width: '100%' }}>
      <Image source={source} contentFit="cover" contentPosition="top" style={{ flex: 1 }} />
      <LinearGradient
        colors={[withAlpha(bg, 0), bg]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ position: 'absolute', bottom: -1, left: 0, right: 0, height: 150 }}
      />
    </View>
  );

  const pageIndicator = (currentIndex: number) => (
    <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
      {[0, 1, 2].map((index) => (
        <View
          key={index}
          style={{
            marginHorizontal: 4,
            height: 8,
            width: currentIndex === index ? 24 : 8,
            backgroundColor: currentIndex === index ? onSurface : withAlpha(onSurface, 0.12),
            borderRadius: 4,
          }}
        />
      ))}
    </View>
  );

  const wideButton = (text: string, onTap: () => void) => (
    <Pressable
      onPress={onTap}
      style={{
        width: '100%',
        height: 56,
        borderRadius: 32,
        backgroundColor: AppColors.primary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ ...theme.textTheme.labelLarge, fontSize: 16, fontWeight: '700', color: Colors.white }}>
        {text}
      </Text>
    </Pressable>
  );

  const getStartedButton = (
    <Pressable
      onPress={async () => {
        await ref.read(tokenStorageProvider).setHasSeenOnboarding();
        if (mountedRef.current) router.go('/login');
      }}
      style={{
        width: '100%',
        height: 52,
        borderRadius: 16,
        backgroundColor: AppColors.primary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ ...theme.textTheme.labelLarge, fontSize: 15, fontWeight: '700', color: Colors.white }}>
        Get Started
      </Text>
    </Pressable>
  );

  const page1 = (
    <View style={{ width, flex: 1 }}>
      {fadedImage(require('../../../../../assets/images/onboarding_1.webp'))}
      <View style={{ flex: 1, paddingHorizontal: 24, alignItems: 'center' }}>
        <Text style={{ ...headline, textAlign: 'center' }}>
          <Text style={{ fontSize: 28, lineHeight: 28 * 1.2 }}>{'Exceptional Food,\n'}</Text>
          <Text style={{ color: primary, fontSize: 25, lineHeight: 25 * 1.2 }}>Delivered Fresh</Text>
        </Text>
        <View style={{ height: 16 }} />
        <Text style={{ ...body, lineHeight: 15 * 1.5 }}>
          {'Experience gourmet-quality meals prepared\nwith care and delivered faster than ever —\nstraight to your doorstep.'}
        </Text>
        <View style={{ flex: 1 }} />
        <StartButton
          onTap={() => void handleStartTap()}
          onSurface={onSurface}
          surface={theme.colorScheme.surface}
          labelStyle={{ ...theme.textTheme.titleMedium, fontSize: 18, fontWeight: '600', color: onSurface }}
        />
        <View style={{ height: 48 }} />
      </View>
    </View>
  );

  const page2 = (
    <View style={{ width, flex: 1 }}>
      {fadedImage(require('../../../../../assets/images/onboarding_2.webp'))}
      <View style={{ flex: 1, paddingHorizontal: 24, alignItems: 'center' }}>
        <Text style={{ ...headline, textAlign: 'center' }}>
          <Text style={{ fontSize: 28, lineHeight: 28 * 1.2 }}>{'Craft Your Own\n'}</Text>
          <Text style={{ color: primary, fontSize: 25, lineHeight: 25 * 1.2 }}>{'Culinary '}</Text>
          <Text style={{ fontSize: 25, lineHeight: 25 * 1.2 }}>Experience</Text>
        </Text>
        <View style={{ height: 16 }} />
        <Text style={{ ...body, lineHeight: 15 * 1.5 }}>
          {'Choose fresh ingredients curated just for you\nand enjoy a meal made your way.'}
        </Text>
        <View style={{ flex: 1 }} />
        {pageIndicator(1)}
        <View style={{ height: 32 }} />
        {wideButton('Continue', nextPage)}
        <View style={{ height: 48 }} />
      </View>
    </View>
  );

  const displaySize = theme.textTheme.displaySmall.fontSize ?? 20;
  const page3 = (
    <View style={{ width, flex: 1 }}>
      {fadedImage(require('../../../../../assets/images/onboarding_3.jpeg'))}
      <View style={{ flex: 1, paddingHorizontal: 24, alignItems: 'center' }}>
        <Text style={{ ...headline, textAlign: 'center', lineHeight: displaySize * 1.2 }}>
          {'Welcome to \n'}
          <Text style={{ color: primary }}>QuickSpicy Restaurant Partner</Text>
        </Text>
        <View style={{ height: 30 }} />
        <Text style={{ ...body, lineHeight: 15 * 1.4 }}>
          {'Order your favorite meals easily and enjoy fast,\nfresh delivery — simple and convenient. '}
        </Text>
        <View style={{ flex: 1 }} />
        {getStartedButton}
        <View style={{ height: 48 }} />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <ScrollView
        ref={pageController}
        horizontal
        pagingEnabled
        bounces={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => {
          // PageView.onPageChanged fires as soon as the page passes the midpoint.
          const index = Math.round(e.nativeEvent.contentOffset.x / width);
          if (index !== currentPage) setCurrentPage(index);
        }}
        contentContainerStyle={{ flexGrow: 1 }}
      >
        {page1}
        {page2}
        {page3}
      </ScrollView>
    </View>
  );
}

const KNOB = 48;

/** Slide-to-start: drag the knob right past 70% of the track to continue; otherwise it springs back. */
function StartButton({
  onTap,
  onSurface,
  surface,
  labelStyle,
}: {
  onTap: () => void;
  onSurface: string;
  surface: string;
  labelStyle: TextStyle;
}) {
  const maxX = useSharedValue(0);
  const x = useSharedValue(0);

  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .onChange((e) => {
      x.value = Math.min(maxX.value, Math.max(0, x.value + e.changeX));
    })
    .onEnd(() => {
      if (maxX.value > 0 && x.value > maxX.value * 0.7) {
        x.value = withTiming(maxX.value, { duration: 150 }, () => {
          runOnJS(onTap)();
          x.value = withDelay(400, withTiming(0, { duration: 0 }));
        });
      } else {
        x.value = withSpring(0, { damping: 18, stiffness: 200 });
      }
    });

  const knobStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  // The label and chevrons fade out as the knob travels, so the track reads as "slide me".
  const hintStyle = useAnimatedStyle(() => ({ opacity: maxX.value > 0 ? 1 - x.value / maxX.value : 1 }));

  return (
    <View
      style={{
        width: '100%',
        height: 64,
        padding: 8,
        backgroundColor: withAlpha(onSurface, 0.05),
        borderRadius: 32,
        justifyContent: 'center',
      }}
      onLayout={(e) => {
        maxX.value = e.nativeEvent.layout.width - 16 - KNOB;
      }}
    >
      <Animated.View style={[{ flexDirection: 'row', alignItems: 'center' }, hintStyle]}>
        <View style={{ width: KNOB }} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={labelStyle}>Start</Text>
        </View>
        <View style={{ flexDirection: 'row' }}>
          <Icon name="arrow_forward_ios" size={16} color={withAlpha(onSurface, 0.3)} />
          <Icon name="arrow_forward_ios" size={16} color={withAlpha(onSurface, 0.6)} />
          <Icon name="arrow_forward_ios" size={16} color={onSurface} />
        </View>
        <View style={{ width: 16 }} />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: 8,
              top: 8,
              width: KNOB,
              height: KNOB,
              backgroundColor: onSurface,
              borderRadius: KNOB / 2,
              alignItems: 'center',
              justifyContent: 'center',
            },
            knobStyle,
          ]}
        >
          <Icon name="room_service" color={surface} />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
