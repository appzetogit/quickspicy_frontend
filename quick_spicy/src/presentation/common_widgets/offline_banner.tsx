import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { useWatch } from '../../core/state/riverpod';
import { networkStatusProvider } from '../../platform/network/network_status_provider';
import { Colors, usePalette } from '../branding/app_colors';

/**
 * A persistent strip shown above the bottom nav while there's no internet —
 * replaces the old blocking dialog so the user can keep browsing cached
 * data instead of being interrupted.
 */
export function OfflineBanner() {
  const isOnline = useWatch(networkStatusProvider);
  const palette = usePalette();
  const [contentH, setContentH] = useState(0);
  // AnimatedSize (200ms): the strip's height animates between 0 and its content.
  const size = useRef(new Animated.Value(isOnline ? 0 : 1)).current;

  useEffect(() => {
    Animated.timing(size, {
      toValue: isOnline ? 0 : 1,
      duration: 200,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [isOnline, size]);

  return (
    <Animated.View
      style={{ overflow: 'hidden', height: size.interpolate({ inputRange: [0, 1], outputRange: [0, contentH] }) }}
    >
      <View
        onLayout={(e) => setContentH(e.nativeEvent.layout.height)}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          backgroundColor: palette.bg('#DC2626'),
          paddingVertical: 8,
          flexDirection: 'row',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <Icon name="wifi_off_rounded" color={Colors.white} size={16} />
        <View style={{ width: 8 }} />
        <Text style={{ color: Colors.white, fontSize: 12, fontWeight: '600' }}>No internet connection</Text>
      </View>
    </Animated.View>
  );
}
