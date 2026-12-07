import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { h, r, sp, w } from '../../../ui/screen_util';
import { Haptics } from '../../../core/utils/haptics';
import { AppColors, Colors } from '../../branding/app_colors';

export function FireParticleShareButton({ onPressed }: { onPressed: () => void }) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // 1200ms, repeat(reverse: true), easeInOut; scale 0.98 → 1.04.
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View style={{ transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1.04] }) }] }}>
      <Pressable
        onPress={() => {
          Haptics.medium();
          onPressed();
        }}
      >
        <View
          style={{
            width: w(220),
            height: h(52),
            borderRadius: r(26),
            shadowColor: AppColors.primary,
            shadowOpacity: 0.4,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 6 },
            elevation: 8,
            backgroundColor: AppColors.primary,
          }}
        >
          <LinearGradient
            colors={[AppColors.primary, AppColors.primaryLight]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={{
              flex: 1,
              borderRadius: r(26),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="share_rounded" color={Colors.white} size={sp(20)} />
            <View style={{ width: w(10) }} />
            <Text style={{ color: Colors.white, fontSize: sp(14), fontWeight: '900', letterSpacing: 1.1 }}>SHARE YOUR TICKET</Text>
          </LinearGradient>
        </View>
      </Pressable>
    </Animated.View>
  );
}
