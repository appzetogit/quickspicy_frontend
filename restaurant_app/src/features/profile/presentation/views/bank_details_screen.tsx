import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, type KeyboardTypeOptions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { showSnackBar } from '../../../../ui/overlay';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import type { RestaurantModel } from '../../../auth/domain/restaurant_model';
import { ImagePickerTile, pickImageWithSourceSheet } from '../../../registration/presentation/widgets/image_picker_tile';
import type { XFile } from '../../../registration/domain/registration_form_data';
import { restaurantRepositoryProvider } from '../../../restaurant_profile/data/restaurant_repository';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';


export function BankDetailsScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const restaurantAsync = useWatch(restaurantProfileControllerProvider);

  const [accountHolderName, setAccountHolderName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmAccountNumber, setConfirmAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [upiId, setUpiId] = useState('');

  const initialized = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  const [upiQrImage, setUpiQrImage] = useState<XFile | null>(null);
  const [existingUpiQrImageUrl, setExistingUpiQrImageUrl] = useState('');
  const [qrLoadFailed, setQrLoadFailed] = useState(false);
  const mountedRef = useRef(true);
  React.useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const initializeFromRestaurant = (restaurant: RestaurantModel) => {
    if (initialized.current) return;
    initialized.current = true;
    setAccountHolderName(restaurant.accountHolderName);
    setAccountNumber(restaurant.accountNumber);
    setConfirmAccountNumber(restaurant.accountNumber);
    setIfscCode(restaurant.ifscCode);
    setUpiId(restaurant.upiId);
    setExistingUpiQrImageUrl(restaurant.upiQrImage);
  };

  // Flutter seeded the controllers during build; here once the data arrives.
  const loaded = restaurantAsync.value;
  React.useEffect(() => {
    if (loaded) initializeFromRestaurant(loaded);
  }, [loaded]);

  const save = async () => {
    if (accountNumber.trim() !== confirmAccountNumber.trim()) {
      showSnackBar({ message: 'Account numbers do not match.', backgroundColor: AppColors.error });
      return;
    }

    setIsSaving(true);
    try {
      const patch: Record<string, any> = {
        accountHolderName: accountHolderName.trim(),
        accountNumber: accountNumber.trim(),
        ifscCode: ifscCode.trim(),
        upiId: upiId.trim(),
      };
      if (upiQrImage != null) {
        const url = await ref.read(restaurantRepositoryProvider).uploadAttachment(upiQrImage, { folder: 'others' });
        patch['upiQrImage'] = url;
      }
      const held = await ref.read(restaurantProfileControllerProvider.notifier).updateProfile(patch);
      if (mountedRef.current) {
        showSnackBar({
          message: held
            ? 'Sent for approval. Payouts keep going to your current account until Quick Spicy approves.'
            : 'Bank details saved.',
        });
        router.pop();
      }
    } catch (e) {
      const message = e instanceof ApiException ? e.message : 'Something went wrong. Please try again.';
      if (mountedRef.current) {
        showSnackBar({ message, backgroundColor: AppColors.error });
      }
    } finally {
      if (mountedRef.current) setIsSaving(false);
    }
  };

  const pick = async () => {
    const file = await pickImageWithSourceSheet();
    if (file != null) setUpiQrImage(file);
  };

  const onSurface = theme.colorScheme.onSurface;

  const label = (text: string) => (
    <View style={{ paddingBottom: 8 }}>
      <Text style={{ fontWeight: '700', fontSize: 14, color: onSurface }}>{text}</Text>
    </View>
  );

  const field = (value: string, onChange: (v: string) => void, keyboardType?: KeyboardTypeOptions) => (
    <View
      style={{
        backgroundColor: theme.cardColor,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.3),
      }}
    >
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={keyboardType}
        style={{ color: onSurface, fontSize: 15, paddingHorizontal: 16, paddingVertical: 14 }}
      />
    </View>
  );

  const qrPlaceholder = (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Text
        style={{ color: theme.isDark ? AppColors.textSecondaryDark : '#9CA3AF', fontSize: 12, fontWeight: '500' }}
      >
        Tap to upload QR
      </Text>
    </View>
  );

  const qrPicker =
    upiQrImage != null ? (
      <ImagePickerTile label="" image={upiQrImage} height={140} onPick={pick} onRemove={() => setUpiQrImage(null)} />
    ) : (
      <Pressable
        onPress={pick}
        style={{
          width: 140,
          height: 140,
          backgroundColor: theme.isDark ? AppColors.surfaceVariantDark : '#FAFAFA',
          borderRadius: 12,
          borderWidth: 1,
          borderColor: withAlpha(theme.dividerColor, 0.5),
          overflow: 'hidden',
        }}
      >
        {existingUpiQrImageUrl.length > 0 && !qrLoadFailed ? (
          <Image
            source={{ uri: existingUpiQrImageUrl }}
            style={{ width: '100%', height: '100%', borderRadius: 12 }}
            contentFit="cover"
            cachePolicy="memory-disk"
            onError={() => setQrLoadFailed(true)}
          />
        ) : (
          qrPlaceholder
        )}
      </Pressable>
    );

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      {/* AppBar */}
      <View
        style={{
          paddingTop: insets.top,
          backgroundColor: theme.scaffoldBackgroundColor,
        }}
      >
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 }}>
          <Pressable
            onPress={() => {
              if (router.canPop()) router.pop();
            }}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back" color={onSurface} />
          </Pressable>
          <View style={{ width: 12 }} />
          <Text style={{ color: onSurface, fontWeight: '700', fontSize: 18 }}>Bank & UPI Details</Text>
        </View>
      </View>
      {restaurantAsync.when({
        loading: () => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={theme.colorScheme.primary} />
          </View>
        ),
        error: (error) => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Text>{error instanceof ApiException ? error.message : 'Failed to load bank details.'}</Text>
          </View>
        ),
        data: () => (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 16 }}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={{ fontWeight: '700', fontSize: 18, color: onSurface }}>Account details</Text>
            <View style={{ height: 24 }} />
            {label('Account holder name')}
            {field(accountHolderName, setAccountHolderName)}
            <View style={{ height: 16 }} />
            {label('Account number')}
            {field(accountNumber, setAccountNumber, 'number-pad')}
            <View style={{ height: 16 }} />
            {label('Confirm account number')}
            {field(confirmAccountNumber, setConfirmAccountNumber, 'number-pad')}
            <View style={{ height: 16 }} />
            {label('IFSC code')}
            {field(ifscCode, setIfscCode)}
            <View style={{ height: 32 }} />
            <View style={{ height: 1, backgroundColor: withAlpha(theme.dividerColor, 0.3) }} />
            <View style={{ height: 32 }} />
            <Text style={{ fontWeight: '700', fontSize: 18, color: onSurface }}>UPI details</Text>
            <View style={{ height: 24 }} />
            {label('UPI ID')}
            {field(upiId, setUpiId)}
            <View style={{ height: 16 }} />
            {label('UPI QR image')}
            <View style={{ height: 8 }} />
            {qrPicker}
            <View style={{ height: 48 }} />
            <Pressable
              disabled={isSaving}
              onPress={save}
              style={{
                height: 52,
                borderRadius: 12,
                backgroundColor: isSaving ? withAlpha(Colors.black, 0.12) : AppColors.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isSaving ? (
                <ActivityIndicator size={20} color={Colors.white} />
              ) : (
                <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 16 }}>Save Details</Text>
              )}
            </Pressable>
            <View style={{ height: 32 + insets.bottom }} />
          </ScrollView>
        ),
      })}
    </View>
  );
}
