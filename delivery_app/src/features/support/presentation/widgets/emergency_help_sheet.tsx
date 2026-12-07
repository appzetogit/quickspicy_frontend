import React from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { showModalBottomSheet, showSnackBar } from '../../../../ui/overlay';
import { read } from '../../../../core/state/riverpod';
import { useIsDarkMode } from '../../../../presentation/branding/app_theme';
import { withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../core/theme/app_colors';
import { indianPhone } from '../../../../core/utils/indian_phone';
import { supportRepositoryProvider } from '../../data/support_repository';

/** `AppColors.of(context)` — brightness-resolved palette from the theme constants. */
function usePaletteColors() {
  const d = useIsDarkMode();
  return {
    background: d ? AppColors.darkBackground : AppColors.lightBackground,
    surface: d ? AppColors.darkSurface : AppColors.lightSurface,
    textPrimary: d ? AppColors.darkTextPrimary : AppColors.lightTextPrimary,
    textSecondary: d ? AppColors.darkTextSecondary : AppColors.lightTextSecondary,
    border: d ? AppColors.darkBorder : AppColors.lightBorder,
  };
}

/**
 * Emergency helplines, fetched from `/food/delivery/emergency-help`.
 *
 * Single implementation shared by the dashboard header and the Help Centre —
 * the numbers are admin-configured, so nothing here is hardcoded.
 */
export async function showEmergencyHelpSheet(): Promise<void> {
  const result = await read(supportRepositoryProvider).getEmergencyHelp();

  const data = result.when({
    success: (d): Record<string, any> | null => d,
    failure: (error): Record<string, any> | null => {
      showSnackBar({ message: error.message });
      return null;
    },
  });
  if (data == null) return;

  // Background drawn by the body (it needs the theme); the frame stays clear.
  await showModalBottomSheet({
    backgroundColor: 'transparent',
    borderRadius: r(28),
    builder: () => <EmergencyHelpSheetBody data={data} />,
  });
}

function EmergencyHelpSheetBody({ data }: { data: Record<string, any> }) {
  const c = usePaletteColors();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        backgroundColor: c.background,
        borderTopLeftRadius: r(28),
        borderTopRightRadius: r(28),
        paddingBottom: insets.bottom,
      }}
    >
      <ScrollView contentContainerStyle={{ padding: w(20) }}>
        <View style={{ alignItems: 'center' }}>
          <View style={{ width: w(40), height: h(4), backgroundColor: c.border, borderRadius: r(2) }} />
        </View>
        <View style={{ height: h(20) }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: sp(18), fontWeight: '900', color: c.textPrimary }}>Emergency Help</Text>
          <Icon name="report_problem_outlined" color={AppColors.error} size={sp(20)} />
        </View>
        <View style={{ height: h(20) }} />
        {_options.map((option) => (
          <EmergencyTile
            key={option.key}
            option={option}
            phone={typeof data[option.key] === 'string' ? (data[option.key] as string) : null}
          />
        ))}
        <View style={{ height: h(8) }} />
      </ScrollView>
    </View>
  );
}

interface EmergencyOption {
  key: string;
  icon: string;
  color: string;
  title: string;
  subtitle: string;
}

const _options: EmergencyOption[] = [
  {
    key: 'medicalEmergency',
    icon: 'local_hospital_outlined',
    color: AppColors.error,
    title: 'Medical Emergency',
    subtitle: 'Call an ambulance',
  },
  {
    key: 'accidentHelpline',
    icon: 'warning_amber_rounded',
    color: AppColors.warning,
    title: 'Accident Helpline',
    subtitle: 'Report an accident',
  },
  {
    key: 'contactPolice',
    icon: 'shield_outlined',
    color: AppColors.primaryDark,
    title: 'Contact Police',
    subtitle: 'Nearest police support',
  },
  {
    key: 'insurance',
    icon: 'verified_user_outlined',
    color: AppColors.success,
    title: 'Insurance',
    subtitle: 'Policy & claim help',
  },
];

function EmergencyTile({ option, phone }: { option: EmergencyOption; phone: string | null }) {
  const c = usePaletteColors();
  const hasPhone = phone != null && phone.length > 0;

  const dial = async (number: string) => {
    const uri = `tel:${indianPhone(number)}`;
    if (await Linking.canOpenURL(uri)) await Linking.openURL(uri);
  };

  return (
    <View style={{ paddingBottom: h(12) }}>
      <Pressable
        // Admin hasn't configured this line — leave it visibly inert rather
        // than dialling nothing.
        onPress={hasPhone ? () => void dial(phone) : undefined}
        disabled={!hasPhone}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          padding: r(16),
          backgroundColor: c.surface,
          borderRadius: r(16),
          borderWidth: 1,
          borderColor: c.border,
        }}
      >
        <View style={{ padding: r(10), backgroundColor: withAlpha(option.color, 0.12), borderRadius: 999 }}>
          <Icon name={option.icon} color={option.color} size={sp(20)} />
        </View>
        <View style={{ width: w(16) }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: sp(15), fontWeight: '700', color: c.textPrimary }}>{option.title}</Text>
          <View style={{ height: h(2) }} />
          <Text style={{ fontSize: sp(12), color: c.textSecondary }}>{hasPhone ? phone : 'Not available'}</Text>
        </View>
        {hasPhone && <Icon name="call_outlined" color={c.textSecondary} size={sp(18)} />}
      </Pressable>
    </View>
  );
}
