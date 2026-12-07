import React from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { useOverlayClose } from '../../ui/overlay';
import { AppColors } from '../../config/theme/app_colors';
import { Colors } from '../../presentation/branding/app_colors';

/** Show with `showDialog<boolean>({ useDefaultContainer: false, builder: () => <ExitAppDialog /> })`. */
export function ExitAppDialog() {
  const pop = useOverlayClose();
  const { width } = useWindowDimensions();

  return (
    <View
      style={{
        width: Math.min(width - 56, 560),
        backgroundColor: Colors.white,
        borderRadius: 28,
        paddingTop: 16,
        paddingHorizontal: 20,
        paddingBottom: 24,
        alignItems: 'center',
      }}
    >
      {/* Top close X button on right */}
      <View style={{ alignSelf: 'stretch', alignItems: 'flex-end' }}>
        <Pressable
          onPress={() => pop(false)}
          style={{ padding: 8, backgroundColor: '#FFF0F0', borderRadius: 20 }}
        >
          <Icon name="close" size={16} color={AppColors.primary} />
        </Pressable>
      </View>

      {/* Door exit illustration graphic */}
      <View style={{ height: 4 }} />
      <ExitIllustration />

      <View style={{ height: 20 }} />

      {/* Title */}
      <Text style={{ fontSize: 22, fontWeight: '800', color: Colors.black87, textAlign: 'center' }}>Exit App?</Text>

      <View style={{ height: 8 }} />

      {/* Subtitle */}
      <Text
        style={{ fontSize: 14, color: Colors.black54, fontWeight: '500', lineHeight: 14 * 1.3, textAlign: 'center' }}
      >
        Are you sure you want to exit the application?
      </Text>

      <View style={{ height: 24 }} />

      {/* Action Buttons Row */}
      <View style={{ flexDirection: 'row', alignSelf: 'stretch' }}>
        {/* Cancel button */}
        <Pressable
          onPress={() => pop(false)}
          style={{
            flex: 1,
            height: 50,
            borderRadius: 16,
            borderWidth: 1.5,
            borderColor: Colors.grey300,
            backgroundColor: Colors.white,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: Colors.black87, fontWeight: '700', fontSize: 15 }}>Cancel</Text>
        </Pressable>
        <View style={{ width: 12 }} />
        {/* Exit button */}
        <Pressable
          onPress={() => pop(true)}
          style={{
            flex: 1,
            height: 50,
            borderRadius: 16,
            backgroundColor: AppColors.primary,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="logout_rounded" size={18} color={Colors.white} />
          <View style={{ width: 6 }} />
          <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 15 }}>Exit</Text>
        </Pressable>
      </View>
    </View>
  );
}

function ExitIllustration() {
  return (
    <View style={{ width: 160, height: 120, alignItems: 'center', justifyContent: 'center' }}>
      {/* Soft peach background circle */}
      <View
        style={{
          position: 'absolute',
          width: 110,
          height: 110,
          borderRadius: 55,
          backgroundColor: AppColors.primarySurfaceSoft,
        }}
      />

      {/* Accent stars/sparkles */}
      <View style={{ position: 'absolute', left: 18, top: 38 }}>
        <Icon name="star_rate_rounded" size={14} color={AppColors.primaryLight} />
      </View>
      <View style={{ position: 'absolute', right: 22, top: 42 }}>
        <Icon name="star_rate_rounded" size={12} color={AppColors.primaryLight} />
      </View>

      {/* Door + Arrow illustration */}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {/* Door Frame & Panel */}
        <View
          style={{
            width: 52,
            height: 68,
            backgroundColor: Colors.white,
            borderTopLeftRadius: 6,
            borderBottomLeftRadius: 6,
            borderWidth: 3,
            borderColor: AppColors.primaryDark,
          }}
        >
          {/* Open Door Panel */}
          <View
            style={{
              position: 'absolute',
              left: 2,
              top: 2,
              bottom: 2,
              width: 32,
              backgroundColor: AppColors.primary,
              borderRadius: 3,
              alignItems: 'flex-end',
              justifyContent: 'center',
              paddingRight: 4,
            }}
          >
            <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: Colors.white }} />
          </View>
        </View>
        <View style={{ width: 6 }} />
        {/* Right Arrow */}
        <Icon name="arrow_forward_rounded" size={34} color={AppColors.primary} />
      </View>
    </View>
  );
}
