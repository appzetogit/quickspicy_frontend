import React from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Haptics } from '../../../core/utils/haptics';
import { AppColors, usePalette } from '../../branding/app_colors';
import { activeOrderViewModelProvider } from '../../orders/viewmodels/active_order_viewmodel';
import { useWatch } from '../../../core/state/riverpod';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';

export interface CustomBottomNavProps {
  currentIndex: number;
  onTap: (index: number) => void;
}

export function CustomBottomNav({ currentIndex, onTap }: CustomBottomNavProps) {
  const palette = usePalette();
  const isDark = palette.isDarkMode;
  // select so the bar only repaints when an order starts or finishes.
  const hasActiveOrder = useWatch(activeOrderViewModelProvider.select((s) => s.activeOrder != null));
  const bottomPadding = useSafeAreaInsets().bottom;
  // Sized in the reference design's pixels (853 wide) scaled to this screen.
  const k = useWindowDimensions().width / 853;
  const px = (n: number) => n * k;

  const item = (icon: string, label: string, index: number, badgeCount = 0) => {
    const isSelected = currentIndex === index;
    const activeColor = AppColors.primary;
    const unselectedColor = isDark ? '#94A3B8' : '#4B5563';
    const pillStyle = { borderRadius: px(42), marginHorizontal: px(2) };
    return (
      <Pressable
        key={index}
        style={styles.item}
        onPress={() => {
          Haptics.light();
          onTap(index);
        }}
      >
        <View
          style={[
            styles.pill,
            pillStyle,
            { backgroundColor: isSelected ? (isDark ? AppColors.primaryTintDarkStrong : AppColors.primaryTint) : 'transparent' },
          ]}
        >
          <View>
            <Icon name={icon} color={isSelected ? activeColor : unselectedColor} size={px(40)} />
            {badgeCount > 0 && (
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: palette.bg('#EF4444'),
                    borderColor: isDark ? AppColors.surfaceDark : palette.line('#FFFFFF'),
                  },
                ]}
              >
                <Text style={styles.badgeText}>{`${badgeCount}`}</Text>
              </View>
            )}
          </View>
          <View style={{ height: px(2) }} />
          <Text
            numberOfLines={1}
            style={{
              color: isSelected ? activeColor : unselectedColor,
              fontSize: px(24),
              lineHeight: px(30),
              fontWeight: isSelected ? '600' : '500',
            }}
          >
            {label}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View
      style={{
        height: px(110) + px(14) + bottomPadding + px(8),
        paddingTop: px(8),
        paddingBottom: bottomPadding + px(14),
        paddingHorizontal: px(25),
        backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#FFFFFF'),
      }}
    >
      <View
        style={[
          styles.bar,
          {
            borderRadius: px(55),
            paddingHorizontal: px(14),
            paddingVertical: px(13),
            backgroundColor: isDark ? AppColors.surfaceDark : palette.bg('#FFFFFF'),
            borderColor: isDark ? AppColors.borderDark : palette.line('#F1F1F1'),
          },
          !isDark && styles.shadow,
        ]}
      >
        {item(currentIndex === 0 ? 'home_rounded' : 'home_outlined', 'Home', 0)}
        {item('search_rounded', 'Search', 1)}
        {item(currentIndex === 2 ? 'shopping_bag_rounded' : 'shopping_outline', 'Orders', 2, hasActiveOrder ? 1 : 0)}
        {item(currentIndex === 3 ? 'label_percent' : 'label_percent_outline', 'Offers', 3)}
        {item(currentIndex === 4 ? 'person_rounded' : 'person_outline_rounded', 'Account', 4)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flex: 1, flexDirection: 'row', borderWidth: 1, alignItems: 'stretch' },
  shadow: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 2 },
    elevation: 10,
  },
  item: { flex: 1, justifyContent: 'center' },
  pill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    right: -6,
    top: -4,
    minWidth: 16,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  badgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900', textAlign: 'center', lineHeight: 11 },
});
