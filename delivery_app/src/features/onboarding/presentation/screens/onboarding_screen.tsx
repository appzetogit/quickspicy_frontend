import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Pressable,
  Text as RNText,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HapticService } from '../../../../core/services/haptic_service';
import { AppColors } from '../../../../core/theme/app_colors';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { router } from '../../../../ui/router';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Text } from '../../../../ui/Text';

const IMAGES: Record<string, ImageSourcePropType> = {
  'assets/images/onboarding_1.webp': require('../../../../../assets/images/onboarding_1.webp'),
  'assets/images/onboarding_2.webp': require('../../../../../assets/images/onboarding_2.webp'),
  'assets/images/onboarding_3.webp': require('../../../../../assets/images/onboarding_3.webp'),
};

// Speaks to the delivery partner about the work, not to a shopper about
// the products — this app is only ever installed by riders.
const _onboardingData: Record<string, string>[] = [
  {
    image: 'assets/images/onboarding_1.webp',
    title: 'Deliver on\n*Your* Schedule',
    subtitle: 'Go online when you want. Take the orders that suit you.',
  },
  {
    image: 'assets/images/onboarding_2.webp',
    title: 'Short Trips,\n*Quick* Payouts',
    subtitle: 'Nearby stores mean shorter rides and more drops per hour.',
  },
  {
    image: 'assets/images/onboarding_3.webp',
    title: 'Track Every\n*Rupee* You Earn',
    subtitle: 'Live earnings, trip history and settlements in one place.',
  },
];

export function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pageController = useRef<FlatList<Record<string, string>>>(null);
  const [currentPage, setCurrentPage] = useState(0);

  const nextPage = () => {
    HapticService.selection();
    if (currentPage < _onboardingData.length - 1) {
      // RN: FlatList scrollToIndex uses the platform's 300ms-ish ease-in-out.
      pageController.current?.scrollToIndex({ index: currentPage + 1, animated: true });
    } else {
      router.go('/phone-login');
    }
  };

  const skip = () => {
    HapticService.selection();
    router.go('/main');
  };

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(e.nativeEvent.contentOffset.x / width);
    if (index !== currentPage) setCurrentPage(index);
  };

  return (
    <View style={{ flex: 1, backgroundColor: Colors.white }}>
      <FlatList
        ref={pageController}
        data={_onboardingData}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        keyExtractor={(item) => item['image']!}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        onMomentumScrollEnd={onScrollEnd}
        renderItem={({ item }) => (
          <View style={{ width }}>
            <OnboardingContent image={item['image']!} title={item['title']!} subtitle={item['subtitle']!} />
          </View>
        )}
      />

      {/* Top Progress Indicators and Skip Button */}
      <View
        style={{
          position: 'absolute',
          top: insets.top + h(20),
          left: w(20),
          right: w(20),
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <View style={{ flexDirection: 'row' }}>
          {_onboardingData.map((_, index) => (
            <Indicator key={index} isActive={index === currentPage} />
          ))}
        </View>
        <Pressable onPress={skip}>
          <Text style={{ fontSize: sp(14), fontWeight: '600', color: Colors.black87 }}>Skip</Text>
        </Pressable>
      </View>

      {/* Bottom Button */}
      <View style={{ position: 'absolute', bottom: h(40), left: w(20), right: w(20) }}>
        <Pressable
          onPress={nextPage}
          style={{
            minHeight: h(56),
            backgroundColor: AppColors.lightNeutralDark,
            borderRadius: r(30),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: Colors.white, fontSize: sp(16), fontWeight: '600' }}>
            {currentPage === _onboardingData.length - 1 ? 'Get Started' : 'Next'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function Indicator({ isActive }: { isActive: boolean }) {
  const t = useRef(new Animated.Value(isActive ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(t, {
      toValue: isActive ? 1 : 0,
      duration: 300,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [isActive, t]);
  return (
    <Animated.View
      style={{
        marginRight: w(8),
        height: h(4),
        width: w(40),
        borderRadius: r(2),
        backgroundColor: t.interpolate({
          inputRange: [0, 1],
          outputRange: [withAlpha(Colors.white, 0.5), Colors.white],
        }),
      }}
    />
  );
}

export interface OnboardingContentProps {
  image: string;
  title: string;
  subtitle: string;
}

export function OnboardingContent({ image, title, subtitle }: OnboardingContentProps) {
  const theme = useAppTheme();
  const { height } = useWindowDimensions();

  const buildRichTitle = () => {
    const parts = title.split('*');
    return (
      <Text
        style={{
          textAlign: 'center',
          fontSize: sp(28),
          fontWeight: 'bold',
          lineHeight: sp(28) * 1.2,
          color: Colors.black,
        }}
      >
        {parts.map((text, idx) => {
          const isHighlighted = idx % 2 !== 0;
          return (
            <RNText key={idx} style={isHighlighted ? { color: theme.primaryColor } : undefined}>
              {text}
            </RNText>
          );
        })}
      </Text>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      {/* Image takes up most of the screen */}
      <Image
        source={IMAGES[image]}
        contentFit="cover"
        contentPosition="top center"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: height * 0.75 }}
      />

      {/* Gradient overlay for smooth transition */}
      <LinearGradient
        colors={[withAlpha(Colors.white, 0), withAlpha(Colors.white, 0.75), Colors.white, Colors.white]}
        locations={[0.0, 0.15, 0.25, 1.0]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ position: 'absolute', top: height * 0.45, left: 0, right: 0, bottom: 0 }}
      />

      {/* Text Content */}
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: height * 0.4,
          paddingHorizontal: w(24),
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        {buildRichTitle()}
        <View style={{ height: h(16) }} />
        <Text style={{ textAlign: 'center', fontSize: sp(14), fontWeight: '400', color: Colors.grey600 }}>
          {subtitle}
        </Text>
        <View style={{ height: h(80) }} />
        {/* Space for the bottom button */}
      </View>
    </View>
  );
}
