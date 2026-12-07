import React, { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Text } from '../../../../ui/Text';
import { Colors } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../config/theme/app_colors';

export interface ChipMultiSelectProps {
  options: string[];
  selected: string[];
  onToggle: (option: string) => void;
}

/** Wrap of toggle-able pills used for cuisines / open-days multi-select. */
export function ChipMultiSelect({ options, selected, onToggle }: ChipMultiSelectProps) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 8 }}>
      {options.map((option) => (
        <Chip key={option} option={option} isSelected={selected.includes(option)} onTap={() => onToggle(option)} />
      ))}
    </View>
  );
}

function Chip({ option, isSelected, onTap }: { option: string; isSelected: boolean; onTap: () => void }) {
  // AnimatedContainer(duration: 150ms) — colour + border cross-fade.
  const t = useSharedValue(isSelected ? 1 : 0);
  useEffect(() => {
    t.value = withTiming(isSelected ? 1 : 0, { duration: 150 });
  }, [isSelected, t]);
  const primary = AppColors.primary;
  const animated = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(t.value, [0, 1], [Colors.white, primary]),
    borderColor: interpolateColor(t.value, [0, 1], [Colors.black12, primary]),
  }));
  return (
    <Pressable onPress={onTap}>
      <Animated.View style={[{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, borderWidth: 1 }, animated]}>
        <Text style={{ color: isSelected ? Colors.white : Colors.black87, fontWeight: '600', fontSize: 13 }}>
          {option}
        </Text>
      </Animated.View>
    </Pressable>
  );
}
