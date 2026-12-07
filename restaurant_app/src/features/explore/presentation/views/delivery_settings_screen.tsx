import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { confirmGoOffline } from '../../../../core/widgets/confirm_go_offline';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme, type AppThemeData } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { showSnackBar } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { Text, TextInput } from '../../../../ui/Text';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';

export function DeliverySettingsScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const restaurantAsync = useWatch(restaurantProfileControllerProvider);

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      <View style={{ paddingTop: insets.top, backgroundColor: theme.scaffoldBackgroundColor }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={() => {
              if (router.canPop()) router.pop();
            }}
            style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back" color={theme.colorScheme.onSurface} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.colorScheme.onSurface, fontWeight: '700', fontSize: 18 }}>
              Delivery Settings
            </Text>
            <Text style={{ color: AppColors.textSecondaryLight, fontSize: 13 }}>Manage your delivery status</Text>
          </View>
        </View>
      </View>
      {restaurantAsync.when({
        loading: () => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={AppColors.primary} />
          </View>
        ),
        error: (error: unknown) => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Text>{error instanceof ApiException ? error.message : 'Failed to load delivery settings.'}</Text>
          </View>
        ),
        data: (restaurant) => (
          <View style={{ padding: 16 }}>
            <StatusCard
              theme={theme}
              isAcceptingOrders={restaurant.isAcceptingOrders}
              onChanged={async (value) => {
                if (!value && !(await confirmGoOffline())) return;
                try {
                  await ref.read(restaurantProfileControllerProvider.notifier).updateAvailability(value);
                } catch (e) {
                  const message = e instanceof ApiException ? e.message : 'Failed to update. Please try again.';
                  showSnackBar({ message, backgroundColor: AppColors.error });
                }
              }}
            />
            <View style={{ height: 16 }} />
            <PackingChargeCard theme={theme} current={restaurant.packagingCharge} />
            <View style={{ height: 16 }} />
            <NoteCard theme={theme} />
          </View>
        ),
      })}
    </View>
  );
}

function StatusCard({
  theme,
  isAcceptingOrders,
  onChanged,
}: {
  theme: AppThemeData;
  isAcceptingOrders: boolean;
  onChanged: (value: boolean) => void;
}) {
  const isDark = theme.isDark;
  const muted = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  return (
    <View
      style={{
        padding: 20,
        backgroundColor: theme.cardColor,
        borderRadius: 20,
        shadowColor: theme.colorScheme.onSurface,
        shadowOpacity: 0.04,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            padding: 10,
            backgroundColor: isDark ? AppColors.surfaceVariantDark : '#F5F6FA',
            borderRadius: 12,
          }}
        >
          <Icon name="local_shipping_outlined" color={theme.colorScheme.onSurface} />
        </View>
        <View style={{ width: 16 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', fontSize: 16, color: theme.colorScheme.onSurface }}>Delivery Status</Text>
          <View style={{ height: 4 }} />
          <Text style={{ color: muted, fontSize: 13 }}>Control when you receive delivery orders</Text>
        </View>
      </View>
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View>
          <Text style={{ fontWeight: '700', fontSize: 16, color: theme.colorScheme.onSurface }}>Turn on delivery</Text>
          <View style={{ height: 4 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: isAcceptingOrders ? Colors.green : Colors.red,
              }}
            />
            <View style={{ width: 6 }} />
            <Text style={{ color: muted, fontSize: 13 }}>
              {isAcceptingOrders ? 'Receiving orders' : 'Not receiving orders'}
            </Text>
          </View>
        </View>
        <Switch
          value={isAcceptingOrders}
          onValueChange={onChanged}
          thumbColor={isAcceptingOrders ? Colors.green : undefined}
          trackColor={{ true: withAlpha(Colors.green, 0.5) }}
        />
      </View>
    </View>
  );
}

/** Same cap as the backend's toPackagingCharge (MAX_PACKAGING_CHARGE). */
const _maxPackingCharge = 500;

/**
 * The restaurant's own packing charge, added once per order to the customer's
 * bill (PATCH /food/restaurant/profile `packagingCharge`; blank or 0 = none).
 */
function PackingChargeCard({ theme, current }: { theme: AppThemeData; current: number | null }) {
  const ref = useProviderRef();
  const isDark = theme.isDark;
  const muted = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const initial = current != null && current > 0 ? String(current) : '';
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);

  const amount = text.trim() === '' ? 0 : Number(text);
  const error =
    Number.isNaN(amount) ? 'Enter a valid amount' : amount > _maxPackingCharge ? `Maximum ₹${_maxPackingCharge} per order` : null;
  const canSave = !saving && error == null && text.trim() !== saved.trim();

  const save = async () => {
    setSaving(true);
    try {
      await ref.read(restaurantProfileControllerProvider.notifier).updateProfile({ packagingCharge: amount });
      const next = amount > 0 ? String(amount) : '';
      setText(next);
      setSaved(next);
      showSnackBar({
        message: amount > 0 ? `Packing charge set to ₹${amount} per order.` : 'Packing charge removed.',
        backgroundColor: '#2E7D32',
      });
    } catch (e) {
      const message = e instanceof ApiException ? e.message : 'Failed to update. Please try again.';
      showSnackBar({ message, backgroundColor: AppColors.error });
    } finally {
      setSaving(false);
    }
  };

  return (
    <View
      style={{
        padding: 20,
        backgroundColor: theme.cardColor,
        borderRadius: 20,
        shadowColor: theme.colorScheme.onSurface,
        shadowOpacity: 0.04,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{ padding: 10, backgroundColor: isDark ? AppColors.surfaceVariantDark : '#F5F6FA', borderRadius: 12 }}
        >
          <Icon name="shopping_bag_outlined" color={theme.colorScheme.onSurface} />
        </View>
        <View style={{ width: 16 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', fontSize: 16, color: theme.colorScheme.onSurface }}>Packing charge</Text>
          <View style={{ height: 4 }} />
          <Text style={{ color: muted, fontSize: 13 }}>Added once to every order's bill. Leave blank for none.</Text>
        </View>
      </View>
      <View style={{ height: 20 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            flex: 1,
            height: 50,
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 14,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: error != null ? AppColors.error : isDark ? AppColors.surfaceVariantDark : Colors.black12,
          }}
        >
          <Text style={{ fontSize: 15, fontWeight: '700', color: theme.colorScheme.onSurface }}>₹</Text>
          <TextInput
            value={text}
            onChangeText={(v) => setText(v.match(/^\d*\.?\d{0,2}/)?.[0] ?? '')}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={muted}
            style={{ flex: 1, marginLeft: 8, fontSize: 15, color: theme.colorScheme.onSurface }}
          />
          <Text style={{ color: muted, fontSize: 13 }}>per order</Text>
        </View>
        <View style={{ width: 12 }} />
        <Pressable
          disabled={!canSave}
          onPress={() => void save()}
          style={{
            height: 50,
            minWidth: 88,
            paddingHorizontal: 18,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: canSave ? AppColors.primary : withAlpha(Colors.black, 0.12),
          }}
        >
          {saving ? (
            <ActivityIndicator size="small" color={Colors.white} />
          ) : (
            <Text style={{ fontWeight: '700', fontSize: 15, color: canSave ? Colors.white : Colors.black38 }}>Save</Text>
          )}
        </Pressable>
      </View>
      {error != null && <Text style={{ marginTop: 6, fontSize: 12, color: AppColors.error }}>{error}</Text>}
    </View>
  );
}

function NoteCard({ theme }: { theme: AppThemeData }) {
  const isDark = theme.isDark;
  return (
    <View
      style={{
        padding: 16,
        backgroundColor: isDark ? withAlpha(AppColors.primary, 0.1) : '#F0F5FF',
        borderRadius: 16,
        borderWidth: 1,
        borderColor: isDark ? withAlpha(AppColors.primary, 0.2) : '#E5EEFF',
      }}
    >
      <Text style={{ color: isDark ? AppColors.textSecondaryDark : '#4A5568', fontSize: 14, lineHeight: 21 }}>
        <Text style={{ fontWeight: '700', color: theme.colorScheme.onSurface, fontSize: 14 }}>Note: </Text>
        When delivery is turned off, customers won't be able to place delivery orders from your restaurant. You can
        turn it back on anytime.
      </Text>
    </View>
  );
}
