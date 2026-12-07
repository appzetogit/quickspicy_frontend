import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type TextInput as RNTextInput } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, sw, w } from '../../../../ui/screen_util';
import { showDialog, useOverlayClose } from '../../../../ui/overlay';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { HapticService } from '../../../../core/services/haptic_service';
import { AppColors } from '../../../../core/theme/app_colors';

export function showOtpBottomSheet({ customerName }: { customerName: string }): Promise<string | undefined> {
  return showDialog<string>({
    barrierDismissible: true,
    useDefaultContainer: false,
    builder: () => (
      <View style={{ width: sw() - w(40) }}>
        <OtpBottomSheetContent customerName={customerName} />
      </View>
    ),
  });
}

export interface OtpBottomSheetContentProps {
  customerName: string;
}

export function OtpBottomSheetContent({ customerName }: OtpBottomSheetContentProps) {
  const pop = useOverlayClose();
  const inputRef = useRef<RNTextInput>(null);
  const [text, setText] = useState('');

  useEffect(() => {
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);

  const onChangeText = (raw: string) => {
    // Digits only (some keyboards slip in "." or "-").
    const next = raw.replace(/[^0-9]/g, '').slice(0, 4);
    setText(next);
    if (next.length === 4) {
      HapticService.medium();
      pop(next);
    }
  };

  return (
    <View
      style={{
        paddingLeft: w(20),
        paddingRight: w(20),
        paddingTop: h(20),
        paddingBottom: h(24),
        backgroundColor: Colors.white,
        borderRadius: r(28),
        shadowColor: Colors.black,
        shadowOpacity: 0.26,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 8 },
        elevation: 12,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ padding: r(8), backgroundColor: '#E8F5E9', borderRadius: 999 }}>
          <Icon name="lock_outline_rounded" color={AppColors.online} size={sp(20)} />
        </View>
        <View style={{ width: w(10) }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '800', fontSize: sp(16), color: Colors.black87 }}>Enter Delivery OTP</Text>
          <Text style={{ fontSize: sp(12), color: Colors.grey600 }}>
            {`Ask ${customerName.length > 0 ? customerName : 'customer'} for 4-digit code`}
          </Text>
        </View>
        <Pressable onPress={() => pop()}>
          <View style={{ padding: r(6), backgroundColor: Colors.grey100, borderRadius: 999 }}>
            <Icon name="close_rounded" size={sp(18)} color={Colors.grey600} />
          </View>
        </Pressable>
      </View>
      <View style={{ height: h(20) }} />

      <View style={{ justifyContent: 'center' }}>
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={onChangeText}
          keyboardType="number-pad"
          // The OTP hint lets the keyboard offer a code it received.
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          maxLength={4}
          autoFocus
          caretHidden
          style={[StyleSheet.absoluteFill, { opacity: 0 }]}
        />
        <Pressable
          // Tapping the boxes brings the keyboard back. Once the rider hid it,
          // the field kept focus, so focusing alone did nothing and there was
          // no way to type again.
          onPress={() => {
            const input = inputRef.current;
            if (!input) return;
            if (input.isFocused()) {
              // RN: no "TextInput.show" channel; re-focusing re-opens the keyboard.
              input.blur();
              requestAnimationFrame(() => input.focus());
            } else {
              input.focus();
            }
          }}
          style={{ flexDirection: 'row', justifyContent: 'space-evenly' }}
        >
          {[0, 1, 2, 3].map((index) => {
            const char = index < text.length ? text[index] : '';
            const isFocused = index === text.length || (index === 3 && text.length === 4);
            return <_OtpBox key={index} char={char} isFocused={isFocused} />;
          })}
        </Pressable>
      </View>
      <View style={{ height: h(12) }} />
    </View>
  );
}

function _OtpBox({ char, isFocused }: { char: string; isFocused: boolean }) {
  const bg = char.length > 0 ? '#F0FDF4' : Colors.grey50;
  const border = isFocused ? AppColors.online : char.length > 0 ? '#86EFAC' : Colors.grey300;
  const borderWidth = isFocused ? 2.0 : 1.0;
  const animated = useAnimatedStyle(() => ({
    backgroundColor: withTiming(bg, { duration: 150 }),
    borderColor: withTiming(border, { duration: 150 }),
    borderWidth: withTiming(borderWidth, { duration: 150 }),
    shadowOpacity: withTiming(isFocused ? 1 : 0, { duration: 150 }),
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          width: w(54),
          height: h(58),
          borderRadius: r(16),
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: withAlpha(AppColors.online, 0.2),
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 2 },
          elevation: isFocused ? 3 : 0,
        },
        animated,
      ]}
    >
      <Text style={{ fontSize: sp(24), fontWeight: 'bold', color: AppColors.lightTextPrimary }}>{char}</Text>
    </Animated.View>
  );
}

