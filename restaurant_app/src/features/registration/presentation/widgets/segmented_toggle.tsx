import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../../../ui/Text';
import { Colors } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../config/theme/app_colors';

export class SegmentedOption<T> {
  constructor(
    readonly value: T,
    readonly label: string,
  ) {}
}

export interface SegmentedToggleProps<T> {
  options: SegmentedOption<T>[];
  value: T | null | undefined;
  onChanged: (value: T) => void;
}

/**
 * The pill-shaped Yes/No (or Savings/Current) selector used in the
 * registration steps — matches the reference screenshot's
 * "Yes, Pure Veg" / "No, Mixed Menu" control.
 */
export function SegmentedToggle<T>({ options, value, onChanged }: SegmentedToggleProps<T>) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {options.map((option, i) => {
        const isSelected = option.value === value;
        return (
          <View key={i} style={{ flex: 1, paddingRight: i === options.length - 1 ? 0 : 10 }}>
            <Pressable
              onPress={() => onChanged(option.value)}
              style={{
                height: 48,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: isSelected ? AppColors.primary : Colors.white,
                borderRadius: 24,
                borderWidth: 1,
                borderColor: isSelected ? AppColors.primary : Colors.black12,
              }}
            >
              <Text style={{ color: isSelected ? Colors.white : Colors.black87, fontWeight: '700', fontSize: 13 }}>
                {option.label}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}
