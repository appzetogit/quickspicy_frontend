import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HapticService } from '../../../../core/services/haptic_service';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import { Colors } from '../../../../presentation/branding/app_colors';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Text } from '../../../../ui/Text';

export interface CustomBottomNavBarProps {
  currentIndex: number;
  onTap: (index: number) => void;
  /** The host's own keyboard signal (its layout shrank), on top of the Keyboard events. */
  keyboardUp?: boolean;
}

/** True while the soft keyboard is up. */
function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    // iOS has will* events (hide before the keyboard animates in); Android only did*.
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

export function CustomBottomNavBar({ currentIndex, onTap, keyboardUp = false }: CustomBottomNavBarProps) {
  const insets = useSafeAreaInsets();
  const c = useAppPalette();
  // With adjustResize the bar rides up on top of the keyboard and covers the
  // field being typed into (wallet withdraw amount, search boxes…). Every tab
  // renders this one bar, so hiding it here fixes all of them.
  const keyboardVisible = useKeyboardVisible();
  // Was a fourth, darker shade unrelated to the palette.
  const tealPrimary = c.isDark ? AppColors.primary : AppColors.primaryDark;
  const unselectedColor = c.textSecondary;
  const borderColor = c.border;

  if (keyboardVisible || keyboardUp) return null;

  const navItem = (p: { icon: string; label: string; index: number }) => (
    <View style={{ flex: 1 }}>
      <NavItem
        {...p}
        isActive={currentIndex === p.index}
        tealPrimary={tealPrimary}
        unselectedColor={unselectedColor}
        onTap={onTap}
      />
    </View>
  );

  return (
    <View
      style={{
        width: '100%',
        backgroundColor: c.surface,
        borderTopWidth: 1,
        borderTopColor: borderColor,
        shadowColor: '#000',
        shadowOpacity: 0.04,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: -3 },
        elevation: 5,
      }}
    >
      <View style={{ paddingBottom: insets.bottom }}>
        <View
          style={{
            paddingTop: h(8),
            paddingBottom: h(6),
            flexDirection: 'row',
            justifyContent: 'space-around',
            alignItems: 'flex-end',
          }}
        >
          {/* 1. Home */}
          {navItem({ icon: 'home_outlined', label: 'Home', index: 0 })}

          {/* 2. Earnings */}
          {navItem({ icon: 'bar_chart_rounded', label: 'Earnings', index: 1 })}

          {/* 3. Center Elevated "New Order" Button */}
          <View style={{ flex: 1 }}>
            <Pressable
              onPress={() => {
                HapticService.medium();
                onTap(2);
              }}
              style={{ alignItems: 'center' }}
            >
              <View
                style={{
                  width: w(44),
                  height: w(44),
                  borderRadius: w(22),
                  backgroundColor: tealPrimary,
                  alignItems: 'center',
                  justifyContent: 'center',
                  shadowColor: tealPrimary,
                  shadowOpacity: 0.3,
                  shadowRadius: 4,
                  shadowOffset: { width: 0, height: 3 },
                  elevation: 4,
                }}
              >
                <Icon name="shopping_bag_rounded" color={Colors.white} size={sp(22)} />
              </View>
              <View style={{ height: h(3) }} />
              <Text
                style={{
                  fontSize: sp(11),
                  fontWeight: currentIndex === 2 ? '700' : '500',
                  color: currentIndex === 2 ? tealPrimary : unselectedColor,
                }}
              >
                New Order
              </Text>
            </Pressable>
          </View>

          {/* 4. Wallet */}
          {navItem({ icon: 'account_balance_wallet_outlined', label: 'Wallet', index: 3 })}

          {/* 5. Profile */}
          {navItem({ icon: 'person_outline_rounded', label: 'Profile', index: 4 })}
        </View>
      </View>
    </View>
  );
}

function NavItem({
  icon,
  label,
  index,
  isActive,
  tealPrimary,
  unselectedColor,
  badgeCount = 0,
  onTap,
}: {
  icon: string;
  label: string;
  index: number;
  isActive: boolean;
  tealPrimary: string;
  unselectedColor: string;
  badgeCount?: number;
  onTap: (index: number) => void;
}) {
  return (
    <Pressable
      onPress={() => {
        if (!isActive) HapticService.light();
        onTap(index);
      }}
      style={{ alignItems: 'center' }}
    >
      <View>
        <Icon name={icon} color={isActive ? tealPrimary : unselectedColor} size={sp(24)} />
        {badgeCount > 0 && (
          <View
            style={{
              position: 'absolute',
              top: -h(3),
              right: -w(6),
              padding: r(2),
              backgroundColor: '#EF4444',
              borderRadius: 999,
              minWidth: w(16),
              minHeight: w(16),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                color: Colors.white,
                fontSize: sp(9),
                fontWeight: '800',
                lineHeight: sp(9),
                textAlign: 'center',
              }}
            >
              {`${badgeCount}`}
            </Text>
          </View>
        )}
      </View>
      <View style={{ height: h(4) }} />
      <Text
        style={{
          fontSize: sp(11),
          fontWeight: isActive ? '700' : '500',
          color: isActive ? tealPrimary : unselectedColor,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
