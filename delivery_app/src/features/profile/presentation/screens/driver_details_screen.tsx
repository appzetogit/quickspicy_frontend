import React, { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardTypeOptions, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppConstants } from '../../../../core/constants/app_constants';
import { AppColors } from '../../../../core/theme/app_colors';
import { useProviderRef, useWatch, type WidgetRef } from '../../../../core/state/riverpod';
import { authControllerProvider } from '../../../auth/application/auth_controller';
import { AuthAuthenticated } from '../../../auth/application/auth_state';
import { displayPartnerId, type DeliveryPartner } from '../../../auth/data/models/delivery_partner';
import { profileRepositoryProvider } from '../../data/profile_repository';
import { validators } from '../../../auth/presentation/screens/registration_screen';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme, type AppThemeData } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { showDialog, showModalBottomSheet, showSnackBar } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Text, TextInput } from '../../../../ui/Text';

export interface DriverDetailsScreenProps {
  /**
   * Which section to show: 'vehicle' or 'bank'. Null shows Personal
   * Information. Each value shows ONLY its own section, not the others.
   */
  section?: string | null;
}

const cardShadow = {
  shadowColor: '#000',
  shadowOpacity: 0.04,
  shadowRadius: 7.5,
  shadowOffset: { width: 0, height: 5 },
  elevation: 3,
} as const;

const _partnerId = displayPartnerId;

function _statusInfo(user: DeliveryPartner | null): [string, string, string] {
  if (user == null) return ['hourglass_empty', Colors.grey, 'Unknown'];
  if (user.isApproved) return ['check_circle_outline', AppColors.success, 'Approved'];
  if (user.isRejected) return ['cancel_outlined', AppColors.error, 'Rejected'];
  if (user.isDeactivated) return ['block', Colors.grey, 'Deactivated'];
  return ['access_time', AppColors.warning, 'Pending'];
}

export function DriverDetailsScreen({ section = null }: DriverDetailsScreenProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const isDarkMode = theme.isDark;
  const textColor = isDarkMode ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
  const bgColor = isDarkMode ? AppColors.darkSurface : AppColors.lightBackground;
  const authState = useWatch(authControllerProvider);
  const user = authState instanceof AuthAuthenticated ? authState.user : null;

  const title = section === 'vehicle' ? 'Vehicle Information' : section === 'bank' ? 'Bank Details' : 'Personal Information';

  return (
    <View style={{ flex: 1, backgroundColor: bgColor }}>
      {/* AppBar */}
      <View style={{ paddingTop: insets.top, height: 56 + insets.top, flexDirection: 'row', alignItems: 'center' }}>
        <Pressable onPress={() => router.pop()} hitSlop={8} style={{ width: 56, alignItems: 'center' }}>
          <Icon name="arrow_back" color={textColor} />
        </Pressable>
        <Text numberOfLines={1} style={{ flex: 1, color: textColor, fontSize: sp(20), fontWeight: 'bold' }}>
          {title}
        </Text>
        <Pressable onPress={() => void router.push('/driver-id-card')}>
          <View
            style={{
              marginRight: w(20),
              paddingHorizontal: w(12),
              paddingVertical: h(6),
              backgroundColor: withAlpha(AppColors.success, 0.1),
              borderRadius: r(20),
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Text style={{ color: isDarkMode ? Colors.grey400 : Colors.grey700, fontSize: sp(12), fontWeight: '600' }}>{'ID: '}</Text>
            <Text style={{ color: AppColors.success, fontSize: sp(12), fontWeight: '800' }}>{_partnerId(user)}</Text>
          </View>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: w(20), paddingBottom: w(20) + insets.bottom }}>
        {section == null && (
          <>
            <ProfileCard theme={theme} textColor={textColor} user={user} />
            <View style={{ height: h(20) }} />
            <View style={{ flexDirection: 'row' }}>
              <View style={{ flex: 1 }}>
                <RatingCard theme={theme} textColor={textColor} user={user} />
              </View>
              <View style={{ width: w(15) }} />
              <View style={{ flex: 1 }}>
                <TotalRatingsCard theme={theme} textColor={textColor} user={user} />
              </View>
            </View>
          </>
        )}
        {section === 'vehicle' && (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: Colors.grey600, fontSize: sp(12), fontWeight: '800', letterSpacing: 1.2 }}>
                VEHICLE ASSETS
              </Text>
              <Pressable
                onPress={() => _openVehicleEditDialog(ref, user)}
                style={{ paddingHorizontal: 12, minHeight: 40, justifyContent: 'center' }}
              >
                <Text style={{ color: theme.primaryColor, fontSize: sp(12), fontWeight: 'bold' }}>EDIT</Text>
              </Pressable>
            </View>
            <View style={{ height: h(12) }} />
            <Pressable onPress={() => _openVehicleEditDialog(ref, user)}>
              <VehicleCard theme={theme} textColor={textColor} user={user} />
            </Pressable>
          </>
        )}
        {section === 'bank' && (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: Colors.grey600, fontSize: sp(12), fontWeight: '800', letterSpacing: 1.2 }}>
                {'BANK & PAYMENTS'}
              </Text>
              <Pressable
                onPress={() => _openBankEditDialog(ref, user)}
                style={{ paddingHorizontal: 12, minHeight: 40, justifyContent: 'center' }}
              >
                <Text style={{ color: textColor, fontSize: sp(12), fontWeight: 'bold' }}>EDIT</Text>
              </Pressable>
            </View>
            <View style={{ height: h(12) }} />
            <BankCard refObj={ref} user={user} />
            <View style={{ height: h(16) }} />
            <UpiQrCodeCard user={user} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

interface CardProps {
  theme: AppThemeData;
  textColor: string;
  user: DeliveryPartner | null;
}

function ProfileCard({ theme, textColor, user }: CardProps) {
  const [statusIcon, statusColor, statusLabel] = _statusInfo(user);
  const location = [
    ...(user?.city != null && user.city.length > 0 ? [user.city] : []),
    ...(user?.state != null && user.state.length > 0 ? [user.state] : []),
  ].join(', ');
  const hasPhoto = user?.profilePhoto != null && user.profilePhoto.length > 0;

  return (
    <View style={{ padding: r(20), backgroundColor: theme.cardColor, borderRadius: r(24), ...cardShadow }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: r(60),
            height: r(60),
            borderRadius: r(30),
            backgroundColor: Colors.grey200,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {hasPhoto ? (
            <Image
              source={{ uri: AppConstants.resolveMediaUrl(user!.profilePhoto) }}
              style={{ width: '100%', height: '100%' }}
              contentFit="cover"
            />
          ) : (
            <Icon name="person" color={Colors.grey500} />
          )}
        </View>
        <View style={{ width: w(16) }} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text
              numberOfLines={1}
              style={{ flexShrink: 1, fontSize: sp(18), fontWeight: 'bold', color: textColor }}
            >
              {user?.name ?? 'Delivery Partner'}
            </Text>
            {user?.isApproved === true && (
              <>
                <View style={{ width: w(6) }} />
                <Icon name="verified" color={AppColors.success} size={sp(18)} />
              </>
            )}
          </View>
          <View style={{ height: h(4) }} />
          <Text style={{ fontSize: sp(13), color: Colors.grey600, fontWeight: '500' }}>
            {location.length > 0 ? `Delivery Partner • ${location}` : 'Delivery Partner'}
          </Text>
        </View>
      </View>
      <View style={{ height: h(20) }} />
      <View style={{ flexDirection: 'row' }}>
        <View
          style={{
            flex: 1,
            paddingVertical: h(12),
            backgroundColor: withAlpha(statusColor, 0.1),
            borderRadius: r(30),
            flexDirection: 'row',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <Icon name={statusIcon} color={statusColor} size={sp(18)} />
          <View style={{ width: w(6) }} />
          <Text style={{ color: statusColor, fontSize: sp(14), fontWeight: '700' }}>{statusLabel}</Text>
        </View>
        <View style={{ width: w(12) }} />
        <View
          style={{
            flex: 1,
            paddingVertical: h(12),
            backgroundColor: withAlpha(Colors.grey, 0.05),
            borderRadius: r(30),
            borderWidth: 1,
            borderColor: withAlpha(Colors.grey, 0.2),
            flexDirection: 'row',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <Icon name="phone_outlined" color={textColor} size={sp(18)} />
          <View style={{ width: w(6) }} />
          <Text style={{ color: textColor, fontSize: sp(14), fontWeight: '700' }}>{user?.phone ?? '—'}</Text>
        </View>
      </View>
    </View>
  );
}

function RatingCard({ theme, textColor, user }: CardProps) {
  return (
    <View style={{ padding: r(16), backgroundColor: theme.cardColor, borderRadius: r(20), ...cardShadow }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontSize: sp(10), fontWeight: '700', color: Colors.grey500 }}>RATING</Text>
        <View style={{ padding: r(4), backgroundColor: withAlpha(theme.primaryColor, 0.1), borderRadius: 999 }}>
          <Icon name="star_border" color={theme.primaryColor} size={sp(14)} />
        </View>
      </View>
      <View style={{ height: h(8) }} />
      <Text style={{ fontSize: sp(16), fontWeight: 'bold', color: textColor }}>
        {user?.rating != null ? user.rating.toFixed(2) : 'New'}
      </Text>
    </View>
  );
}

function TotalRatingsCard({ theme, textColor, user }: CardProps) {
  return (
    <View style={{ padding: r(16), backgroundColor: theme.cardColor, borderRadius: r(20), ...cardShadow }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontSize: sp(10), fontWeight: '700', color: Colors.grey500 }}>TOTAL RATINGS</Text>
        <View style={{ padding: r(4), backgroundColor: withAlpha(Colors.grey, 0.1), borderRadius: 999 }}>
          <Icon name="star_border" color={Colors.grey} size={sp(14)} />
        </View>
      </View>
      <View style={{ height: h(8) }} />
      <Text style={{ fontSize: sp(16), fontWeight: 'bold', color: textColor }}>
        {user?.totalRatings != null ? `${user.totalRatings}` : '-'}
      </Text>
    </View>
  );
}

function VehicleCard({ theme, textColor, user }: CardProps) {
  const parts = [
    ...(user?.vehicleType != null && user.vehicleType.length > 0 ? [user.vehicleType.toUpperCase()] : []),
    ...(user?.vehicleNumber != null && user.vehicleNumber.length > 0 ? [user.vehicleNumber] : []),
  ];
  const label = parts.length > 0 ? parts.join(' • ') : 'Not set';

  return (
    <View
      style={{
        padding: r(16),
        backgroundColor: theme.cardColor,
        borderRadius: r(20),
        ...cardShadow,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View style={{ padding: r(12), backgroundColor: withAlpha(theme.primaryColor, 0.1), borderRadius: r(16) }}>
        <Icon name="motorcycle" color={theme.primaryColor} size={sp(28)} />
      </View>
      <View style={{ width: w(16) }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: sp(10), fontWeight: '700', color: Colors.grey500 }}>VEHICLE DETAILS</Text>
        <View style={{ height: h(4) }} />
        <Text style={{ fontSize: sp(14), fontWeight: 'bold', color: textColor }}>{label}</Text>
        {(user?.vehicleName ?? '').length > 0 && (
          <Text numberOfLines={1} style={{ fontSize: sp(12), color: Colors.grey600, marginTop: h(2) }}>
            {user!.vehicleName}
          </Text>
        )}
      </View>
      <Icon name="edit_outlined" color={Colors.grey500} size={sp(18)} />
    </View>
  );
}

const VEHICLE_TYPES: [string, string, string][] = [
  ['bike', 'Bike', 'two_wheeler_rounded'],
  ['scooter', 'Scooter', 'electric_scooter_rounded'],
  ['electric', 'EV', 'electric_bike_rounded'],
  ['bicycle', 'Bicycle', 'pedal_bike_rounded'],
];

/** Indian registration: MH12AB1234 / DL3CAB1234, or Bharat series 22BH1234AB
 * (same rule as registration and the backend's register validator). */
const _vehiclePattern = /^(?:[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2})$/;
const _normVehicle = (v: string) => v.trim().toUpperCase().replace(/[\s-]/g, '');

function _openVehicleEditDialog(ref: WidgetRef, user: DeliveryPartner | null): void {
  void showDialog<boolean>({
    useDefaultContainer: false,
    builder: (close) => <VehicleEditDialog user={user} refObj={ref} close={close} />,
  }).then((updated) => {
    if (updated === true) {
      showSnackBar({ message: 'Vehicle details updated' });
      void ref.read(authControllerProvider.notifier).checkAuthStatus();
    }
  });
}

function VehicleEditDialog({
  user,
  refObj,
  close,
}: {
  user: DeliveryPartner | null;
  refObj: WidgetRef;
  close: (v?: boolean) => void;
}) {
  const theme = useAppTheme();
  const textColor = theme.isDark ? Colors.white : Colors.black87;
  const initialType = (user?.vehicleType ?? '').toLowerCase();
  const [type, setType] = useState(VEHICLE_TYPES.some(([v]) => v === initialType) ? initialType : 'bike');
  const [name, setName] = useState(user?.vehicleName ?? '');
  const [number, setNumber] = useState(user?.vehicleNumber ?? '');
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const mounted = useRef(true);
  React.useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const needsNumber = type !== 'bicycle';
  const numberError = !needsNumber
    ? null
    : _normVehicle(number).length === 0
      ? 'Enter your vehicle number'
      : _vehiclePattern.test(_normVehicle(number))
        ? null
        : 'Vehicle number should look like MH12AB1234 or 22BH1234AB';
  const nameError = name.trim().length === 0 ? 'Enter the vehicle make / model' : null;

  const submit = async () => {
    setShowErrors(true);
    if (numberError != null || nameError != null) return;
    setSaving(true);
    // PATCH /food/delivery/profile reads vehicleType / vehicleName /
    // vehicleNumber and rejects a number held by another partner.
    const result = await refObj.read(profileRepositoryProvider).updateProfile({
      vehicleType: type,
      vehicleName: name.trim(),
      ...(needsNumber ? { vehicleNumber: _normVehicle(number) } : {}),
    });
    if (!mounted.current) return;
    setSaving(false);
    result.when({
      success: () => close(true),
      failure: (e) => showSnackBar({ message: e.message }),
    });
  };

  return (
    <View
      style={{
        marginHorizontal: w(20),
        marginVertical: h(24),
        maxHeight: '90%',
        alignSelf: 'stretch',
        padding: w(24),
        backgroundColor: theme.colorScheme.surface,
        borderRadius: r(24),
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontSize: sp(20), fontWeight: 'bold', color: textColor }}>Edit Vehicle</Text>
        <Pressable onPress={() => close(false)} hitSlop={r(12)}>
          <Icon name="close" color={Colors.grey} size={sp(24)} />
        </Pressable>
      </View>
      <View style={{ height: h(16) }} />
      <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: sp(12), fontWeight: '700', color: Colors.grey600 }}>Vehicle type</Text>
        <View style={{ height: h(8) }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: w(8) }}>
          {VEHICLE_TYPES.map(([value, label, icon]) => {
            const selected = type === value;
            return (
              <Pressable
                key={value}
                onPress={() => setType(value)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: w(12),
                  paddingVertical: h(8),
                  borderRadius: r(20),
                  borderWidth: 1.5,
                  borderColor: selected ? theme.primaryColor : withAlpha(Colors.grey, 0.3),
                  backgroundColor: selected ? withAlpha(theme.primaryColor, 0.1) : 'transparent',
                }}
              >
                <Icon name={icon} color={selected ? theme.primaryColor : Colors.grey500} size={sp(16)} />
                <View style={{ width: w(6) }} />
                <Text
                  style={{ fontSize: sp(13), fontWeight: selected ? '700' : '500', color: selected ? theme.primaryColor : textColor }}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={{ height: h(16) }} />
        <BankField
          value={name}
          onChange={setName}
          label="Make / Model (e.g. Honda Activa)"
          icon="two_wheeler_rounded"
          error={showErrors ? nameError : null}
        />
        {needsNumber && (
          <>
            <View style={{ height: h(16) }} />
            <BankField
              value={number}
              onChange={(v) => setNumber(v.toUpperCase())}
              label="Vehicle Number (MH12AB1234)"
              icon="pin_outlined"
              autoCapitalize="characters"
              error={showErrors ? numberError : null}
            />
          </>
        )}
      </ScrollView>
      <View style={{ height: h(24) }} />
      <Pressable
        onPress={saving ? undefined : submit}
        style={{
          backgroundColor: saving ? withAlpha(theme.colorScheme.onSurface, 0.12) : theme.primaryColor,
          paddingVertical: h(16),
          borderRadius: r(16),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {saving ? (
          <ActivityIndicator size="small" color={Colors.white} />
        ) : (
          <Text style={{ fontSize: sp(16), fontWeight: 'bold', color: AppColors.onPrimary }}>Save Vehicle</Text>
        )}
      </Pressable>
    </View>
  );
}

function _openBankEditDialog(ref: WidgetRef, user: DeliveryPartner | null): void {
  void showDialog<boolean>({
    useDefaultContainer: false,
    builder: (close) => <BankEditDialog user={user} refObj={ref} close={close} />,
  }).then((updated) => {
    if (updated === true) {
      void ref.read(authControllerProvider.notifier).checkAuthStatus();
    }
  });
}

function BankCard({ refObj, user }: { refObj: WidgetRef; user: DeliveryPartner | null }) {
  const accountNumber = user?.bankAccountNumber;
  const hasBank = accountNumber != null && accountNumber.length > 0;
  const masked =
    hasBank && accountNumber.length >= 4
      ? `XXXX XXXX XXXX ${accountNumber.substring(accountNumber.length - 4)}`
      : hasBank
        ? accountNumber
        : null;

  return (
    <Pressable onPress={hasBank ? undefined : () => _openBankEditDialog(refObj, user)}>
      <View style={{ padding: r(24), backgroundColor: AppColors.darkBackground, borderRadius: r(24) }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={{ fontSize: sp(10), fontWeight: '600', color: Colors.grey500 }}>BANK ACCOUNT</Text>
            <View style={{ height: h(4) }} />
            <Text style={{ fontSize: sp(18), fontWeight: 'bold', color: Colors.white }}>
              {hasBank ? (user?.bankName ?? 'Bank Account') : 'Link Account'}
            </Text>
          </View>
          <View style={{ padding: r(12), backgroundColor: withAlpha(Colors.white, 0.1), borderRadius: r(12) }}>
            <Icon name="account_balance" color={Colors.white} size={sp(24)} />
          </View>
        </View>
        <View style={{ height: h(30) }} />
        <Text
          style={{ fontSize: sp(16), letterSpacing: hasBank ? 2 : 0, fontWeight: '600', color: Colors.white }}
        >
          {masked ?? 'No account linked yet'}
        </Text>
        {hasBank && (
          <>
            <View style={{ height: h(16) }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <View>
                <Text style={{ fontSize: sp(10), fontWeight: '600', color: Colors.grey500 }}>ACCOUNT HOLDER</Text>
                <View style={{ height: h(4) }} />
                <Text style={{ fontSize: sp(14), fontWeight: '600', color: Colors.white }}>
                  {user?.bankAccountHolderName ?? '—'}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: sp(10), fontWeight: '600', color: Colors.grey500 }}>IFSC CODE</Text>
                <View style={{ height: h(4) }} />
                <Text style={{ fontSize: sp(14), fontWeight: '600', color: Colors.white }}>
                  {user?.bankIfscCode ?? '—'}
                </Text>
              </View>
            </View>
          </>
        )}
      </View>
    </Pressable>
  );
}

function BankEditDialog({
  user,
  refObj,
  close,
}: {
  user: DeliveryPartner | null;
  refObj: WidgetRef;
  close: (v?: boolean) => void;
}) {
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : Colors.black87;
  const [holder, setHolder] = useState(user?.bankAccountHolderName ?? '');
  const [account, setAccount] = useState(user?.bankAccountNumber ?? '');
  const [ifsc, setIfsc] = useState(user?.bankIfscCode ?? '');
  const [bankName, setBankName] = useState(user?.bankName ?? '');
  const [upi, setUpi] = useState(user?.upiId ?? '');
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const mounted = useRef(true);
  React.useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const required = (v: string) => (v.trim().length === 0 ? 'Required' : null);
  const accountError = required(account) ?? validators.bankAccount(account);
  const ifscError = required(ifsc) ?? validators.bankIfsc(ifsc);
  const { width: screenW, height: screenH } = useWindowDimensions();

  const submit = async () => {
    setShowErrors(true);
    if ([holder, bankName].some((v) => required(v) != null) || accountError != null || ifscError != null) return;
    setSaving(true);
    const result = await refObj.read(profileRepositoryProvider).updateBankDetails({
      accountHolderName: holder.trim(),
      accountNumber: account.trim(),
      ifscCode: ifsc.trim().toUpperCase(),
      bankName: bankName.trim(),
      upiId: upi.trim().length === 0 ? null : upi.trim(),
    });
    if (!mounted.current) return;
    setSaving(false);
    result.when({
      success: () => close(true),
      failure: (e) => showSnackBar({ message: e.message }),
    });
  };

  return (
    <View
      style={{
        marginHorizontal: w(20),
        marginVertical: h(24),
        // In pixels: a percentage resolves against the dialog's own
        // content-sized wrapper and clipped the last field.
        maxHeight: screenH * 0.85,
        // A fixed width: stretch let the dialog shrink to its inputs and cut
        // the labels off.
        width: screenW - w(40),
        padding: w(24),
        backgroundColor: theme.colorScheme.surface,
        borderRadius: r(24),
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontSize: sp(20), fontWeight: 'bold', color: textColor }}>Bank Details</Text>
        <Pressable onPress={() => close(false)} hitSlop={r(12)}>
          <Icon name="close" color={Colors.grey} size={sp(24)} />
        </Pressable>
      </View>
      <View style={{ height: h(20) }} />
      <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
        <BankField
          value={holder}
          onChange={setHolder}
          label="Account Holder Name"
          icon="person_outline"
          error={showErrors ? required(holder) : null}
        />
        <View style={{ height: h(16) }} />
        <BankField
          value={account}
          onChange={setAccount}
          label="Account Number"
          icon="numbers_outlined"
          keyboardType="number-pad"
          error={showErrors ? accountError : null}
        />
        <View style={{ height: h(16) }} />
        <BankField
          value={ifsc}
          onChange={setIfsc}
          label="IFSC Code"
          icon="account_balance_outlined"
          autoCapitalize="characters"
          error={showErrors ? ifscError : null}
        />
        <View style={{ height: h(16) }} />
        <BankField
          value={bankName}
          onChange={setBankName}
          label="Bank Name"
          icon="corporate_fare_outlined"
          error={showErrors ? required(bankName) : null}
        />
        <View style={{ height: h(16) }} />
        <BankField value={upi} onChange={setUpi} label="UPI ID (optional)" icon="qr_code_scanner_outlined" />
      </ScrollView>
      <View style={{ height: h(24) }} />
      <Pressable
        onPress={saving ? undefined : submit}
        style={{
          backgroundColor: saving ? withAlpha(theme.colorScheme.onSurface, 0.12) : theme.primaryColor,
          paddingVertical: h(16),
          borderRadius: r(16),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {saving ? (
          <View style={{ width: w(20), height: w(20), alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="small" color={Colors.white} />
          </View>
        ) : (
          <Text style={{ fontSize: sp(16), fontWeight: 'bold', color: AppColors.onPrimary }}>Save Details</Text>
        )}
      </Pressable>
    </View>
  );
}

function BankField({
  value,
  onChange,
  label,
  icon,
  keyboardType = 'default',
  autoCapitalize = 'none',
  error = null,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  icon: string;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'characters';
  error?: string | null;
}) {
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const fillColor = isDark ? Colors.grey800 : Colors.grey100;
  const [focused, setFocused] = useState(false);
  const floating = focused || value.length > 0;

  return (
    <View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: fillColor,
          borderRadius: r(16),
          borderWidth: error != null ? 1 : focused ? 1.5 : 0,
          borderColor: error != null ? AppColors.error : theme.primaryColor,
        }}
      >
        <View style={{ paddingLeft: 12, paddingRight: 4 }}>
          <Icon name={icon} color={Colors.grey500} size={sp(20)} />
        </View>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          {floating && (
            <Text style={{ fontSize: sp(11), color: Colors.grey600, paddingHorizontal: w(12), paddingTop: h(8) }}>
              {label}
            </Text>
          )}
          <TextInput
            value={value}
            onChangeText={onChange}
            keyboardType={keyboardType}
            autoCapitalize={autoCapitalize}
            placeholder={floating ? undefined : label}
            placeholderTextColor={Colors.grey600}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            style={{
              fontSize: sp(14),
              color: theme.colorScheme.onSurface,
              paddingHorizontal: w(12),
              paddingTop: floating ? h(2) : h(16),
              paddingBottom: floating ? h(8) : h(16),
            }}
          />
        </View>
      </View>
      {error != null && (
        <Text style={{ fontSize: 12, color: AppColors.error, marginTop: 4, marginLeft: 12 }}>{error}</Text>
      )}
    </View>
  );
}

/**
 * The rider's UPI QR code: shown if one is on file, with a way to upload or
 * replace it. Saved through the bank-details route, which already accepted a
 * `upiQrCode` image — the app just had nowhere to send one after KYC.
 */
function UpiQrCodeCard({ user }: { user: DeliveryPartner | null }) {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [uploading, setUploading] = useState(false);
  const [imageState, setImageState] = useState<'loading' | 'ok' | 'error'>('loading');
  const mounted = useRef(true);
  React.useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const pickAndUpload = async () => {
    const source = await showModalBottomSheet<'gallery' | 'camera'>({
      builder: (close) => (
        <View style={{ paddingBottom: insets.bottom }}>
          <Pressable
            onPress={() => close('gallery')}
            style={{ minHeight: 72, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}
          >
            <Icon name="photo_library_outlined" color={theme.colorScheme.onSurface} />
            <View style={{ width: 16 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, color: theme.colorScheme.onSurface }}>Choose from gallery</Text>
              <Text style={{ fontSize: 14, color: theme.hintColor }}>{"A screenshot of your UPI app's QR"}</Text>
            </View>
          </Pressable>
          <Pressable
            onPress={() => close('camera')}
            style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}
          >
            <Icon name="photo_camera_outlined" color={theme.colorScheme.onSurface} />
            <View style={{ width: 16 }} />
            <Text style={{ fontSize: 16, color: theme.colorScheme.onSurface }}>Take a photo</Text>
          </Pressable>
        </View>
      ),
    });
    if (source == null) return;
    // Kept sharp enough to scan: a QR shrunk too far stops reading.
    // RN: expo-image-picker has no maxWidth; quality 0.9 matches imageQuality 90.
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9 };
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const res =
      source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const picked = res.canceled ? null : res.assets[0];
    if (picked == null || !mounted.current) return;

    setUploading(true);
    const result = await ref.read(profileRepositoryProvider).uploadUpiQrCode(picked.uri);
    if (!mounted.current) return;
    let error: string | null = null;
    result.when({ success: () => {}, failure: (e) => (error = e.message) });
    if (error == null) {
      await ref.read(authControllerProvider.notifier).refreshProfile();
    }
    if (!mounted.current) return;
    setUploading(false);
    showSnackBar({ message: error ?? 'UPI QR code saved' });
  };

  const qr = user?.upiQrCode;
  const hasQr = qr != null && qr.length > 0;
  const disabledColor = withAlpha(theme.colorScheme.onSurface, 0.38);

  return (
    <View
      style={{
        width: '100%',
        padding: r(16),
        backgroundColor: theme.colorScheme.surface,
        borderRadius: r(18),
        borderWidth: 1,
        borderColor: theme.isDark ? withAlpha(Colors.white, 0.12) : '#E5E7EB',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name="qr_code_2_rounded" color={AppColors.primaryDark} size={sp(22)} />
        <View style={{ width: w(8) }} />
        <Text style={{ flex: 1, fontSize: sp(14), fontWeight: '800', color: theme.isDark ? Colors.white : Colors.black87 }}>UPI QR Code</Text>
      </View>
      <View style={{ height: h(12) }} />
      {hasQr ? (
        <View style={{ alignItems: 'center' }}>
          <View style={{ width: w(180), height: w(180), borderRadius: r(12), overflow: 'hidden' }}>
            <Image
              source={{ uri: AppConstants.resolveMediaUrl(qr) }}
              style={{ width: w(180), height: w(180) }}
              contentFit="contain"
              cachePolicy="memory-disk"
              onLoadStart={() => setImageState('loading')}
              onLoad={() => setImageState('ok')}
              onError={() => setImageState('error')}
            />
            {imageState !== 'ok' && (
              <View
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {imageState === 'loading' ? (
                  <ActivityIndicator color={theme.primaryColor} />
                ) : (
                  <Icon name="broken_image_outlined" color={Colors.black54} />
                )}
              </View>
            )}
          </View>
        </View>
      ) : (
        <Text style={{ fontSize: sp(12.5), color: theme.isDark ? Colors.grey400 : Colors.grey700 }}>
          {'No QR code added yet. Add the QR from your UPI app so payments ' + 'can reach you.'}
        </Text>
      )}
      <View style={{ height: h(14) }} />
      <Pressable
        onPress={uploading ? undefined : pickAndUpload}
        style={{
          width: '100%',
          height: h(44),
          borderRadius: h(22),
          borderWidth: 1,
          borderColor: uploading ? withAlpha(theme.colorScheme.onSurface, 0.12) : AppColors.primaryDark,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {uploading ? (
          <View style={{ width: w(16), height: w(16), alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="small" color={theme.primaryColor} />
          </View>
        ) : (
          <Icon name={hasQr ? 'refresh_rounded' : 'upload_rounded'} size={18} color={AppColors.primaryDark} />
        )}
        <View style={{ width: 8 }} />
        <Text style={{ fontSize: 14, fontWeight: '500', color: uploading ? disabledColor : AppColors.primaryDark }}>
          {uploading ? 'Uploading…' : hasQr ? 'Replace QR code' : 'Upload QR code'}
        </Text>
      </Pressable>
    </View>
  );
}
