import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { showModalBottomSheet, useOverlayClose } from '../../../ui/overlay';
import { Haptics } from '../../../core/utils/haptics';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';

export interface FilterOptions {
  sortBy: 'relevance' | 'rating' | 'deliveryTime' | 'costLowHigh';
  pureVeg: boolean;
  nearAndFast: boolean;
  rating4Plus: boolean;
}

interface FilterBottomSheetProps {
  initialOptions: FilterOptions;
  onApply: (options: FilterOptions) => void;
}

export function FilterBottomSheetContent({
  initialOptions,
  onApply,
}: FilterBottomSheetProps) {
  const close = useOverlayClose();
  const theme = useAppTheme();
  const palette = usePalette();
  const isDark = theme.isDark;
  const primary = theme.colorScheme.primary || AppColors.primary;

  const [options, setOptions] = useState<FilterOptions>(initialOptions);

  const sortItems: Array<{ key: FilterOptions['sortBy']; label: string; icon: string }> = [
    { key: 'relevance', label: 'Relevance (Default)', icon: 'sort' },
    { key: 'rating', label: 'Rating: High to Low', icon: 'star_rounded' },
    { key: 'deliveryTime', label: 'Delivery Time: Fastest', icon: 'bolt' },
    { key: 'costLowHigh', label: 'Cost: Low to High', icon: 'payments_rounded' },
  ];

  return (
    <View
      style={{
        backgroundColor: isDark ? AppColors.surfaceDark : AppColors.surfaceLight,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        paddingHorizontal: 20,
        paddingTop: 16,
        paddingBottom: 32,
      }}
    >
      {/* Handle */}
      <View
        style={{
          width: 40,
          height: 4,
          borderRadius: 2,
          backgroundColor: isDark ? AppColors.darkBorder : '#CBD5E1',
          alignSelf: 'center',
          marginBottom: 16,
        }}
      />

      {/* Title */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Text style={{ fontSize: 17, fontWeight: '800', color: isDark ? Colors.white : AppColors.textPrimaryLight }}>
          Filters & Sort
        </Text>
        <Pressable
          onPress={() => {
            Haptics.light();
            setOptions({
              sortBy: 'relevance',
              pureVeg: false,
              nearAndFast: false,
              rating4Plus: false,
            });
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: '700', color: primary }}>Clear all</Text>
        </Pressable>
      </View>

      {/* Sort Section */}
      <Text
        style={{
          fontSize: 13,
          fontWeight: '700',
          color: palette.fg(AppColors.textSecondaryLight),
          textTransform: 'uppercase',
          marginBottom: 10,
        }}
      >
        Sort By
      </Text>
      {sortItems.map((item) => {
        const isSelected = options.sortBy === item.key;
        return (
          <Pressable
            key={item.key}
            onPress={() => {
              Haptics.light();
              setOptions({ ...options, sortBy: item.key });
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingVertical: 10,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Icon name={item.icon} size={18} color={isSelected ? primary : palette.fg(AppColors.textSecondaryLight)} />
              <View style={{ width: 10 }} />
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: isSelected ? '700' : '500',
                  color: isSelected ? primary : isDark ? Colors.white : AppColors.textPrimaryLight,
                }}
              >
                {item.label}
              </Text>
            </View>
            <View
              style={{
                width: 20,
                height: 20,
                borderRadius: 10,
                borderWidth: 2,
                borderColor: isSelected ? primary : '#94A3B8',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isSelected && (
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: primary,
                  }}
                />
              )}
            </View>
          </Pressable>
        );
      })}

      <View style={{ height: 16 }} />

      {/* Quick Filters */}
      <Text
        style={{
          fontSize: 13,
          fontWeight: '700',
          color: palette.fg(AppColors.textSecondaryLight),
          textTransform: 'uppercase',
          marginBottom: 10,
        }}
      >
        Quick Filters
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pressable
          onPress={() => {
            Haptics.light();
            setOptions({ ...options, pureVeg: !options.pureVeg });
          }}
          style={{
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: 20,
            backgroundColor: options.pureVeg
              ? isDark
                ? withAlpha('#16A34A', 0.25)
                : '#DCFCE7'
              : isDark
                ? AppColors.cardDark
                : AppColors.lightContainer,
            borderWidth: 1,
            borderColor: options.pureVeg ? '#16A34A' : 'transparent',
          }}
        >
          <Text
            style={{
              fontSize: 13,
              fontWeight: '700',
              color: options.pureVeg ? '#16A34A' : isDark ? Colors.white : AppColors.textPrimaryLight,
            }}
          >
            Pure Veg
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            Haptics.light();
            setOptions({ ...options, nearAndFast: !options.nearAndFast });
          }}
          style={{
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: 20,
            backgroundColor: options.nearAndFast
              ? isDark
                ? withAlpha(primary, 0.25)
                : withAlpha(primary, 0.1)
              : isDark
                ? AppColors.cardDark
                : AppColors.lightContainer,
            borderWidth: 1,
            borderColor: options.nearAndFast ? primary : 'transparent',
          }}
        >
          <Text
            style={{
              fontSize: 13,
              fontWeight: '700',
              color: options.nearAndFast ? primary : isDark ? Colors.white : AppColors.textPrimaryLight,
            }}
          >
            ⚡ Near & Fast
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            Haptics.light();
            setOptions({ ...options, rating4Plus: !options.rating4Plus });
          }}
          style={{
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: 20,
            backgroundColor: options.rating4Plus
              ? isDark
                ? withAlpha(AppColors.ratingStar, 0.25)
                : '#FEF3C7'
              : isDark
                ? AppColors.cardDark
                : AppColors.lightContainer,
            borderWidth: 1,
            borderColor: options.rating4Plus ? AppColors.ratingStar : 'transparent',
          }}
        >
          <Text
            style={{
              fontSize: 13,
              fontWeight: '700',
              color: options.rating4Plus ? '#D97706' : isDark ? Colors.white : AppColors.textPrimaryLight,
            }}
          >
            ★ Rating 4.0+
          </Text>
        </Pressable>
      </View>

      <View style={{ height: 24 }} />

      {/* Apply Button */}
      <Pressable
        onPress={() => {
          Haptics.medium();
          onApply(options);
          close();
        }}
        style={{
          backgroundColor: primary,
          borderRadius: 14,
          paddingVertical: 14,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 15, fontWeight: '800', color: Colors.white }}>Apply Filters</Text>
      </Pressable>
    </View>
  );
}

export class FilterBottomSheet {
  static show(initialOptions: FilterOptions, onApply: (opts: FilterOptions) => void): Promise<void> {
    return showModalBottomSheet<void>({
      builder: () => <FilterBottomSheetContent initialOptions={initialOptions} onApply={onApply} />,
    });
  }
}
