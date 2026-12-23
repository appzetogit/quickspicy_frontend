import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { showDialog, showModalBottomSheet, showSnackBar } from '../../../ui/overlay';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { AddressModel } from '../../../data/models/address_model';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { checkoutViewModelProvider } from '../../checkout/viewmodels/checkout_viewmodel';
import { RouteNames } from '../../navigation/route_names';
import { addressViewModelProvider } from '../viewmodels/address_viewmodel';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { LocationPermissionBanner, requestLocationAccess } from '../../home/widgets/location_access_prompt';
import { UserLocation, exploringHereProvider, pinnedHereProvider, sameLatLng, userLocationProvider } from '../../home/viewmodels/user_location_provider';

/// Switches which saved address the order goes to.
///
/// Picking one makes it the default, because that is what the cart, checkout
/// and the price preview all read — there is no separate "selected address"
/// anywhere, so setting the default is what actually moves the order.
export class AddressPickerSheet {
  private constructor() {}

  static async show(): Promise<void> {
    // What was picked runs once the sheet is gone: the home page reloading
    // during the slide-down made it stutter and hang.
    const then = await showModalBottomSheet<() => unknown>({
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: 'transparent',
      borderRadius: 0,
      builder: (close) => <AddressPickerBody close={close} />,
    });
    await then?.();
  }
}

function AddressPickerBody({ close }: { close: (then?: () => unknown) => void }) {
  const theme = useAppTheme();
  const palette = usePalette();
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const isDark = theme.isDark;
  const addresses = useWatch(addressViewModelProvider);
  const exploring = useWatch(exploringHereProvider);
  const signedIn = useWatch(authViewModelProvider).value != null;

  const mounted = useRef(true);
  // Saved addresses that never arrived (a slow or dropped first request) are
  // asked for again here; the sheet used to say there were none.
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const reload = async () => {
    setLoading(true);
    setFailed(false);
    const book = ref.read(addressViewModelProvider.notifier);
    await book.load();
    if (!mounted.current) return;
    setLoading(false);
    setFailed(book.error != null);
  };
  useEffect(() => {
    mounted.current = true;
    if (signedIn && addresses.length === 0) void reload();
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [finding, setFinding] = useState(false);
  const [findError, setFindError] = useState<string | null>(null);
  const findMe = async () => {
    if (finding) return;
    Haptics.light();
    setFinding(true);
    setFindError(null);
    let here = null;
    let access = true;
    try {
      here = await UserLocation.current({ forceRefresh: true });
      if (here == null) {
        access = await requestLocationAccess().then(
          () => true,
          () => false,
        );
        here = await UserLocation.current({ forceRefresh: true });
      }
    } catch {
      // Told below.
    }
    // Closed, or another address picked, while looking.
    if (!mounted.current) return;
    setFinding(false);
    if (here == null) {
      setFindError(
        access
          ? "Couldn't find you. Check that location is on, or pick an address below."
          : 'Turn on location to see restaurants near you.',
      );
      return;
    }
    const point = { lat: here.latitude, lng: here.longitude };
    close(() => {
      // Kept as the place until the customer picks again.
      ref.read(pinnedHereProvider.notifier).set(point);
      ref.read(exploringHereProvider.notifier).set(true);
      ref.invalidate(userLocationProvider);
      // The first answer can be an old fix from elsewhere; the fresh one, when
      // it lands, replaces it unless the customer has picked again meanwhile.
      void UserLocation.freshFix().then((p) => {
        if (p != null && sameLatLng(ref.read(pinnedHereProvider), point) && ref.read(exploringHereProvider)) {
          ref.read(pinnedHereProvider.notifier).set({ lat: p.latitude, lng: p.longitude });
        }
      });
    });
  };

  const select = (address: AddressModel) => {
    Haptics.light();
    close(async () => {
      const alreadyThere = address.isDefault && !ref.read(exploringHereProvider);
      // Both at once, so the app moves straight to this address.
      void ref.read(addressViewModelProvider.notifier).setDefaultAddress(address.id);
      ref.read(exploringHereProvider.notifier).set(false);
      if (alreadyThere) return;
      // After the new place has spread, so the bill is asked for once. Null:
      // the bill follows the selected address; naming this one kept it priced
      // here after the customer moved on to another.
      await new Promise((done) => setTimeout(done, 0));
      await ref.read(checkoutViewModelProvider.notifier).setAddress(null);
    });
  };

  const edit = (address: AddressModel) =>
    close(async () => {
      const saved = await router.push(RouteNames.addAddress, address);
      // The bill is measured to the address, which may have moved.
      if (saved != null) await ref.read(checkoutViewModelProvider.notifier).recalculate();
    });

  const remove = async (address: AddressModel) => {
    const sure = await showDialog<boolean>({ builder: (done) => <DeleteAddressDialog address={address} done={done} /> });
    if (sure !== true) return;
    const book = ref.read(addressViewModelProvider.notifier);
    if (!(await book.deleteAddress(address.id))) {
      showSnackBar({ message: book.error ?? 'Could not delete this address. Please try again.' });
      return;
    }
    const checkout = ref.read(checkoutViewModelProvider.notifier);
    if (ref.read(checkoutViewModelProvider).addressId === address.id) await checkout.setAddress(null);
    else if (address.isDefault) await checkout.recalculate();
  };

  const showOptions = async (address: AddressModel) => {
    Haptics.medium();
    const choice = await showModalBottomSheet<'edit' | 'delete'>({
      builder: (done) => <AddressOptions address={address} done={done} />,
    });
    if (choice === 'edit') edit(address);
    if (choice === 'delete') await remove(address);
  };

  return (
    <View
      style={{
        maxHeight: height * 0.7,
        backgroundColor: isDark ? palette.bg('#0F172A') : palette.bg(Colors.white),
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingTop: 12,
        paddingHorizontal: 20,
        paddingBottom: 20 + insets.bottom,
      }}
    >
      <View style={{ alignItems: 'center' }}>
        <View
          style={{
            width: 38,
            height: 4,
            marginBottom: 16,
            backgroundColor: isDark ? palette.bg('#334155') : palette.bg('#CBD5E1'),
            borderRadius: 2,
          }}
        />
      </View>
      {/* Offered here rather than only on Home: this sheet is what opens when
          location is off, so the invitation to turn it on belongs here. */}
      <LocationPermissionBanner borderRadius={14} />

      <Text style={{ fontSize: 18, fontWeight: '900', color: isDark ? Colors.white : palette.fg('#0F172A') }}>
        Select Delivery Address
      </Text>
      <View style={{ height: 4 }} />
      <Text
        style={{
          fontSize: 12,
          fontWeight: '500',
          color: isDark ? palette.fg('#94A3B8') : palette.fg('#64748B'),
        }}
      >
        {addresses.length === 0
          ? 'Browse restaurants that deliver to this address'
          : 'Tap an address to deliver there'}
      </Text>
      <View style={{ height: 14 }} />

      {/* Browse without saving an address; one is asked for at checkout. */}
      <Pressable
        onPress={() => void findMe()}
        disabled={finding}
      >
        <View
          style={{
            marginBottom: 10,
            padding: 12,
            backgroundColor: exploring ? palette.bg(AppColors.primaryTint) : isDark ? '#1E293B' : Colors.white,
            borderRadius: 14,
            borderColor: exploring ? AppColors.primary : palette.line('#E2E8F0'),
            borderWidth: exploring ? 1.4 : 1,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          {finding ? (
            <ActivityIndicator size="small" color={AppColors.primary} style={{ width: 20, height: 20 }} />
          ) : (
            <Icon name="my_location_rounded" size={20} color={AppColors.primary} />
          )}
          <View style={{ width: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '900', color: isDark ? Colors.white : palette.fg('#0F172A') }}>
              {finding ? 'Finding your location…' : 'Use my current location'}
            </Text>
            <View style={{ height: 2 }} />
            <Text style={{ fontSize: 11.5, color: findError != null ? '#DC2626' : palette.fg('#64748B') }}>
              {findError ?? 'Explore restaurants near you. You can add the address at checkout.'}
            </Text>
          </View>
        </View>
      </Pressable>

      {addresses.length === 0 ? (
        <View style={{ paddingVertical: 18 }}>
          {loading ? (
            <ActivityIndicator size="small" color={AppColors.primary} />
          ) : (
            <Text
              style={{
                fontSize: 13,
                fontWeight: '500',
                color: isDark ? palette.fg('#94A3B8') : palette.fg('#64748B'),
              }}
            >
              {failed ? "Couldn't load your saved addresses." : 'No saved addresses yet.'}
            </Text>
          )}
          {failed && !loading && (
            <Pressable onPress={() => void reload()} accessibilityRole="button" style={{ paddingVertical: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: AppColors.primary }}>Try again</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <ScrollView style={{ flexShrink: 1 }}>
          {addresses.map((address, i) => {
            const selected = address.isDefault && !exploring;
            return (
              <React.Fragment key={address.id || i}>
                {i > 0 && <View style={{ height: 8 }} />}
                <Pressable
                  onLongPress={() => void showOptions(address)}
                  onPress={() => select(address)}
                >
                  <View
                    style={{
                      padding: 12,
                      backgroundColor: selected
                        ? palette.bg(AppColors.primaryTint)
                        : isDark
                          ? '#1E293B'
                          : Colors.white,
                      borderRadius: 14,
                      borderColor: selected ? AppColors.primary : palette.line('#E2E8F0'),
                      borderWidth: selected ? 1.4 : 1,
                      flexDirection: 'row',
                      alignItems: 'flex-start',
                    }}
                  >
                    <Icon
                      name={selected ? 'radio_button_checked_rounded' : 'radio_button_unchecked_rounded'}
                      size={20}
                      color={selected ? AppColors.primary : palette.fg('#94A3B8')}
                    />
                    <View style={{ width: 10 }} />
                    <View style={{ flex: 1 }}>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 14,
                          fontWeight: '900',
                          color: isDark ? Colors.white : palette.fg('#0F172A'),
                        }}
                      >
                        {address.title.length === 0 ? 'Address' : address.title}
                      </Text>
                      {address.fullAddress.length > 0 && (
                        <>
                          <View style={{ height: 2 }} />
                          <Text
                            numberOfLines={3}
                            style={{
                              fontSize: 11.5,
                              lineHeight: 11.5 * 1.3,
                              fontWeight: '500',
                              color: palette.fg('#64748B'),
                            }}
                          >
                            {address.fullAddress}
                          </Text>
                        </>
                      )}
                    </View>
                    {/* Edit and delete were behind a long press nobody found. */}
                    <Pressable
                      onPress={() => void showOptions(address)}
                      accessibilityRole="button"
                      accessibilityLabel="Edit or delete this address"
                      hitSlop={10}
                      style={{ paddingLeft: 8, paddingVertical: 2 }}
                    >
                      <Icon name="more_vert" size={20} color={palette.fg('#64748B')} />
                    </Pressable>
                  </View>
                </Pressable>
              </React.Fragment>
            );
          })}
        </ScrollView>
      )}

      <View style={{ height: 14 }} />
      <Pressable
        onPress={() => {
          Haptics.light();
          close(() => router.push(RouteNames.addAddress));
        }}
        style={({ pressed }) => ({
          alignSelf: 'stretch',
          height: 46,
          borderRadius: 12,
          borderWidth: 1.4,
          borderColor: AppColors.primaryDeep,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 16,
          backgroundColor: pressed ? palette.bg(AppColors.primaryTint) : 'transparent',
        })}
      >
        <Icon name="add_rounded" size={18} color={AppColors.primaryDeep} />
        <View style={{ width: 8 }} />
        <Text style={{ fontSize: 13.5, fontWeight: '900', color: AppColors.primaryDeep }}>Add New Address</Text>
      </Pressable>
    </View>
  );
}

function AddressOptions({ address, done }: { address: AddressModel; done: (choice?: 'edit' | 'delete') => void }) {
  const isDark = useAppTheme().isDark;
  const ink = isDark ? Colors.white : '#0F172A';
  const option = (choice: 'edit' | 'delete', icon: string, label: string, color: string) => (
    <Pressable
      onPress={() => {
        Haptics.light();
        done(choice);
      }}
      accessibilityRole="button"
      style={{ height: 50, flexDirection: 'row', alignItems: 'center' }}
    >
      <Icon name={icon} size={20} color={color} />
      <Text style={{ marginLeft: 12, fontSize: 14, fontWeight: '600', color }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 10 }}>
      <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '700', color: ink }}>
        {address.title.length === 0 ? 'Address' : address.title}
      </Text>
      <Text numberOfLines={2} style={{ marginBottom: 6, fontSize: 12, color: isDark ? '#94A3B8' : '#64748B' }}>
        {address.fullAddress}
      </Text>
      {option('edit', 'edit_outlined', 'Edit address', ink)}
      {option('delete', 'delete_outline_rounded', 'Delete address', '#EF4444')}
    </View>
  );
}

function DeleteAddressDialog({ address, done }: { address: AddressModel; done: (sure?: boolean) => void }) {
  const isDark = useAppTheme().isDark;
  const muted = isDark ? '#94A3B8' : '#64748B';
  const action = (label: string, color: string, sure: boolean) => (
    <Pressable
      onPress={() => done(sure)}
      accessibilityRole="button"
      style={{ height: 44, paddingHorizontal: 14, justifyContent: 'center' }}
    >
      <Text style={{ fontSize: 14, fontWeight: '700', color }}>{label}</Text>
    </Pressable>
  );
  return (
    <View>
      <Text style={{ fontSize: 17, fontWeight: '700', color: isDark ? Colors.white : '#0F172A' }}>Delete address?</Text>
      <Text numberOfLines={3} style={{ marginTop: 6, fontSize: 13, color: muted }}>
        {address.fullAddress}
      </Text>
      <View style={{ marginTop: 12, flexDirection: 'row', justifyContent: 'flex-end' }}>
        {action('Cancel', muted, false)}
        {action('Delete', '#EF4444', true)}
      </View>
    </View>
  );
}
