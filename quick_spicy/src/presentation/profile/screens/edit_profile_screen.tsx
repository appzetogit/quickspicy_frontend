import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
  type TextInput as RNTextInput,
  type KeyboardTypeOptions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Haptics } from '../../../core/utils/haptics';
import { authRemoteDataSourceProvider } from '../../../di/auth_providers';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { AppColors, Colors, lerpColor, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { addressViewModelProvider } from '../../address/viewmodels/address_viewmodel';
import type { AddressModel } from '../../../data/models/address_model';
import { RouteNames } from '../../navigation/route_names';
import { Text, TextInput } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { showDialog, showModalBottomSheet } from '../../../ui/overlay';
import { h, r, sp, w } from '../../../ui/screen_util';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';


const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/// Human-readable date for the row on screen.
function formatDate(dt: Date): string {
  return `${dt.getDate()} ${MONTHS_LONG[dt.getMonth()]} ${dt.getFullYear()}`;
}

/// The wire format the profile API accepts: `YYYY-MM-DD`.
///
/// Kept separate from [formatDate] on purpose — the display string was being
/// sent as-is and the server rejected the whole save with "Invalid date format".
function isoDate(dt: Date): string {
  return (
    `${dt.getFullYear().toString().padStart(4, '0')}-` +
    `${(dt.getMonth() + 1).toString().padStart(2, '0')}-` +
    `${dt.getDate().toString().padStart(2, '0')}`
  );
}

/// Dart `DateTime.tryParse` for the stored `YYYY-MM-DD` / ISO strings.
function tryParseDate(s: string): Date | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(s);
  if (m && s.length === 10) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

export function EditProfileScreen() {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const mountedRef = useRef(true);

  // Real values only — never a hardcoded fallback that would get saved.
  const [initial] = useState(() => ref.read(authViewModelProvider).value ?? null);
  const [name, setName] = useState(initial?.name ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');

  /// Null until the customer actually has one. Defaulting to a date meant
  /// every save wrote an invented birthday for people who never set it.
  const [selectedDob, setSelectedDob] = useState<Date | null>(() => tryParseDate(initial?.dateOfBirth ?? ''));

  const [scrolled, setScrolled] = useState(false);

  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const editFieldSheet = (o: {
    title: string;
    initialText: string;
    label: string;
    hint: string;
    button: string;
    keyboardType?: KeyboardTypeOptions;
    onSave: (v: string) => void;
  }) => {
    Haptics.light();
    void showModalBottomSheet({
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: 'transparent',
      borderRadius: 0,
      builder: (close) => (
        <EditFieldSheet
          title={o.title}
          initialText={o.initialText}
          label={o.label}
          hint={o.hint}
          button={o.button}
          keyboardType={o.keyboardType}
          onSubmit={(text) => {
            Haptics.light();
            if (text.trim().length > 0) o.onSave(text.trim());
            close();
          }}
        />
      ),
    });
  };

  const editNameDialog = () =>
    editFieldSheet({
      title: 'Edit Full Name ✏️',
      initialText: name,
      label: 'Full Name',
      hint: 'Enter your full name',
      button: 'Update Name',
      onSave: setName,
    });

  const editEmailDialog = () =>
    editFieldSheet({
      title: 'Edit Email Address ✉️',
      initialText: email,
      label: 'Email Address',
      hint: 'name@example.com',
      button: 'Update Email',
      keyboardType: 'email-address',
      onSave: setEmail,
    });

  const editPhoneDialog = () =>
    editFieldSheet({
      title: 'Edit Phone Number 📞',
      initialText: phone,
      label: 'Mobile Number',
      hint: '10-digit mobile number',
      button: 'Update Phone',
      keyboardType: 'phone-pad',
      onSave: setPhone,
    });

  const selectDateOfBirth = async () => {
    Haptics.light();
    const now = new Date();
    const picked = await showDialog<Date>({
      useDefaultContainer: false,
      builder: (close) => (
        <MaterialDatePicker
          initialDate={selectedDob ?? new Date(2000, 0, 1)}
          firstDate={new Date(1950, 0, 1)}
          lastDate={now}
          onCancel={() => close()}
          onOk={(d) => close(d)}
        />
      ),
    });
    if (picked != null) {
      setSelectedDob(picked);
    }
  };

  const saveChanges = async () => {
    Haptics.success();

    const notifier = ref.read(authViewModelProvider.notifier);
    const saved = await notifier.updateProfile({
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      avatarUrl: initial?.avatarUrl ?? null,
      dateOfBirth: selectedDob == null ? null : isoDate(selectedDob),
    });

    if (!mountedRef.current) return;

    // Only claim success when the server actually stored it.
    if (!saved) {
      AppSnackbar.error(notifier.lastError ?? 'Could not save your profile. Please try again.');
      return;
    }

    AppSnackbar.success('Profile information updated successfully! 🎉', { duration: 2000 });
    router.pop();
  };

  const isDark = theme.isDark;
  const backgroundColor = isDark ? AppColors.backgroundDark : '#F9FAFB';
  const cardBg = isDark ? AppColors.surfaceDark : Colors.white;
  const textColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const secondaryTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  useWatch(addressViewModelProvider);
  const defaultAddr = ref.read(addressViewModelProvider.notifier).defaultAddress;
  const savedCount = useWatch(addressViewModelProvider).length;
  const homeAddressText =
    defaultAddr != null && defaultAddr.fullAddress.length > 0
      ? defaultAddr.fullAddress
      : 'Tap to add your delivery address';
  const chevronColor = isDark ? AppColors.borderDark : palette.fg('#CCCCCC');

  const cardDecoration = {
    backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
    borderRadius: r(16),
    borderWidth: 1,
    borderColor: isDark ? AppColors.borderDark : palette.line('#EEEEEE'),
    shadowColor: '#000000',
    shadowOpacity: isDark ? 0.2 : 0.03,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  } as const;

  const divider = (
    <View
      style={{
        height: 1,
        marginLeft: w(14),
        marginRight: w(14),
        backgroundColor: isDark ? AppColors.borderDark : palette.line('#F2F2F2'),
      }}
    />
  );

  const editableRow = (o: {
    icon: string;
    label: string;
    value: string;
    actionWidget?: React.ReactNode;
    onTap?: () => void;
  }) => (
    <Pressable
      onPress={o.onTap}
      style={({ pressed }) => ({ backgroundColor: pressed ? withAlpha(textColor, 0.05) : 'transparent' })}
    >
      <View style={{ paddingHorizontal: w(14), paddingVertical: h(12), flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ padding: r(8), backgroundColor: palette.bg(AppColors.primaryTint), borderRadius: 999 }}>
          <Icon name={o.icon} color={AppColors.primary} size={sp(18)} />
        </View>
        <View style={{ width: w(12) }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: sp(11), color: secondaryTextColor }}>{o.label}</Text>
          <View style={{ height: h(2) }} />
          <Text numberOfLines={1} style={{ fontSize: sp(13.5), fontWeight: '700', color: textColor }}>
            {o.value}
          </Text>
        </View>
        {o.actionWidget != null && (
          <>
            <View style={{ width: w(8) }} />
            {o.actionWidget}
          </>
        )}
      </View>
    </Pressable>
  );

  const verifiedBadge = (
    <View
      style={{
        paddingHorizontal: w(8),
        paddingVertical: h(3),
        backgroundColor: palette.bg('#DCFCE7'),
        borderRadius: r(12),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Icon name="check_circle_rounded" color={palette.fg('#16A34A')} size={sp(11)} />
      <View style={{ width: w(4) }} />
      <Text style={{ fontSize: sp(10.5), fontWeight: '700', color: palette.fg('#16A34A') }}>Verified</Text>
    </View>
  );

  const sectionTitle = (title: string) => (
    <Text style={{ fontSize: sp(14), fontWeight: '700', color: textColor }}>{title}</Text>
  );

  const showSavedAddresses = () => {
    const addresses = ref.read(addressViewModelProvider);
    void showModalBottomSheet<void>({
      isScrollControlled: true,
      borderRadius: 24,
      builder: (close) => (
        <SavedAddressesListSheet
          addresses={addresses}
          onAdd={() => {
            close();
            void router.push(RouteNames.addAddress);
          }}
        />
      ),
    });
  };


  return (
    <View style={{ flex: 1, backgroundColor }}>
      {/* AppBar (centerTitle, scrolledUnderElevation: 1) */}
      <View
        style={{
          backgroundColor: scrolled ? lerpColor(cardBg, theme.colorScheme.primary, 0.05) : cardBg,
          paddingTop: insets.top,
        }}
      >
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: 56, alignItems: 'center', justifyContent: 'center' }}>
            <Pressable
              onPress={() => {
                Haptics.light();
                router.pop();
              }}
              style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="chevron_left_rounded" size={sp(28)} color={textColor} />
            </Pressable>
          </View>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ color: textColor, fontSize: sp(18), fontWeight: '700' }}>Edit Profile</Text>
            <Text style={{ color: secondaryTextColor, fontSize: sp(11.5), fontWeight: '400' }}>
              Update your profile information
            </Text>
          </View>
          <View style={{ width: 56 }} />
        </View>
      </View>

      <ScrollView
        style={{ flex: 1, marginBottom: insets.bottom }}
        contentContainerStyle={{ paddingHorizontal: w(16), paddingVertical: h(16) }}
        onScroll={(e) => {
          const s = e.nativeEvent.contentOffset.y > 0;
          if (s !== scrolled) setScrolled(s);
        }}
        scrollEventThrottle={32}
      >
        {/* 2. PERSONAL INFORMATION CARD */}
        {sectionTitle('Personal Information')}
        <View style={{ height: h(8) }} />
        <View style={cardDecoration}>
          <View style={{ borderRadius: r(16), overflow: 'hidden' }}>
            {/* Full Name (Editable) */}
            {editableRow({
              icon: 'person_outline_rounded',
              label: 'Full Name',
              value: name,
              actionWidget: <Icon name="edit_outlined" size={sp(18)} color={secondaryTextColor} />,
              onTap: editNameDialog,
            })}
            {divider}

            {/* Mobile Number (Editable) */}
            {editableRow({
              icon: 'phone_in_talk_rounded',
              label: 'Mobile Number',
              value: phone,
              actionWidget: (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {verifiedBadge}
                  <View style={{ width: w(6) }} />
                  <Icon name="edit_outlined" size={sp(16)} color={secondaryTextColor} />
                </View>
              ),
              onTap: editPhoneDialog,
            })}
            {divider}

            {/* Email Address (Editable) — no "Verified": emails are not verified. */}
            {editableRow({
              icon: 'mail_outline_rounded',
              label: 'Email Address',
              value: email.trim().length === 0 ? 'Add your email' : email,
              actionWidget: (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Icon name="edit_outlined" size={sp(16)} color={secondaryTextColor} />
                </View>
              ),
              onTap: editEmailDialog,
            })}
            {divider}

            {/* Date of Birth (Editable via DatePicker) */}
            {editableRow({
              icon: 'calendar_today_outlined',
              label: 'Date of Birth',
              value: selectedDob == null ? 'Add your date of birth' : formatDate(selectedDob),
              actionWidget: <Icon name="keyboard_arrow_down_rounded" size={sp(20)} color={secondaryTextColor} />,
              onTap: () => void selectDateOfBirth(),
            })}
          </View>
        </View>

        <View style={{ height: h(20) }} />

        {/* 3. ADDRESS CARD */}
        {sectionTitle('Address')}
        <View style={{ height: h(8) }} />
        <View style={cardDecoration}>
          <View style={{ borderRadius: r(16), overflow: 'hidden' }}>
            {/* Home Address — the saved list, same as Profile › Addresses. */}
            {editableRow({
              icon: 'location_on_outlined',
              label: savedCount > 1 ? `Default Address · ${savedCount} saved` : 'Default Address',
              value: homeAddressText,
              actionWidget: <Icon name="chevron_right_rounded" size={sp(20)} color={chevronColor} />,
              onTap: () => {
                Haptics.light();
                showSavedAddresses();
              },
            })}
            {divider}

            {/* Add Work Address */}
            <Pressable
              onPress={() => {
                Haptics.light();
                void router.push(RouteNames.addAddress);
              }}
              style={({ pressed }) => ({ backgroundColor: pressed ? withAlpha(textColor, 0.05) : 'transparent' })}
            >
              <View
                style={{ paddingHorizontal: w(14), paddingVertical: h(12), flexDirection: 'row', alignItems: 'center' }}
              >
                <View style={{ padding: r(8), backgroundColor: palette.bg(AppColors.primaryTint), borderRadius: 999 }}>
                  <Icon name="map_outlined" color={AppColors.primary} size={sp(18)} />
                </View>
                <View style={{ width: w(12) }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: sp(13.5), fontWeight: '700', color: textColor }}>
                    Add Work Address (Optional)
                  </Text>
                  <View style={{ height: h(2) }} />
                  <Text style={{ fontSize: sp(11), color: secondaryTextColor }}>
                    Add your work address for better delivery
                  </Text>
                </View>
                <Icon name="chevron_right_rounded" size={sp(20)} color={chevronColor} />
              </View>
            </Pressable>
          </View>
        </View>

        <View style={{ height: h(24) }} />

        {/* 5. SAVE CHANGES BUTTON */}
        <Pressable
          onPress={() => void saveChanges()}
          style={({ pressed }) => ({
            alignSelf: 'stretch',
            height: h(48),
            borderRadius: r(24),
            backgroundColor: pressed ? lerpColor(AppColors.primary, '#FFFFFF', 0.1) : AppColors.primary,
            alignItems: 'center',
            justifyContent: 'center',
          })}
        >
          <Text style={{ fontSize: sp(15), fontWeight: '700', color: Colors.white }}>Save Changes</Text>
        </Pressable>
        <View style={{ height: h(16) }} />
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------

function EditFieldSheet({
  title,
  initialText,
  label,
  hint,
  button,
  keyboardType,
  onSubmit,
}: {
  title: string;
  initialText: string;
  label: string;
  hint: string;
  button: string;
  keyboardType?: KeyboardTypeOptions;
  onSubmit: (text: string) => void;
}) {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const [text, setText] = useState(initialText);

  return (
    <View
      style={{
        padding: r(20),
        paddingBottom: r(20) + insets.bottom,
        backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
        borderTopLeftRadius: r(24),
        borderTopRightRadius: r(24),
      }}
    >
      <Text style={{ fontSize: sp(17), fontWeight: '700' }}>{title}</Text>
      <View style={{ height: h(14) }} />
      <OutlinedLabelField
        value={text}
        onChangeText={setText}
        label={label}
        hint={hint}
        keyboardType={keyboardType}
        radius={r(12)}
        autoFocus
      />
      <View style={{ height: h(18) }} />
      <Pressable
        onPress={() => onSubmit(text)}
        style={({ pressed }) => ({
          alignSelf: 'stretch',
          height: h(46),
          borderRadius: r(12),
          backgroundColor: pressed ? lerpColor(AppColors.primary, '#FFFFFF', 0.1) : AppColors.primary,
          alignItems: 'center',
          justifyContent: 'center',
          elevation: 1,
          shadowColor: '#000000',
          shadowOpacity: 0.15,
          shadowRadius: 1,
          shadowOffset: { width: 0, height: 1 },
        })}
      >
        <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 14 }}>{button}</Text>
      </Pressable>
    </View>
  );
}

/// Material OutlineInputBorder TextField with a floating labelText.
function OutlinedLabelField({
  value,
  onChangeText,
  label,
  hint,
  keyboardType,
  radius,
  autoFocus,
}: {
  value: string;
  onChangeText: (v: string) => void;
  label: string;
  hint: string;
  keyboardType?: KeyboardTypeOptions;
  radius: number;
  autoFocus?: boolean;
}) {
  const theme = useAppTheme();
  const palette = usePalette();
  const inputRef = useRef<RNTextInput>(null);
  const [focused, setFocused] = useState(false);
  const floating = focused || value.length > 0;
  const anim = useRef(new Animated.Value(floating ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: floating ? 1 : 0,
      duration: 150,
      easing: Easing.out(Easing.ease),
      useNativeDriver: false,
    }).start();
  }, [floating, anim]);

  useEffect(() => {
    if (!autoFocus) return;
    const t = setTimeout(() => inputRef.current?.focus(), 100);
    return () => clearTimeout(t);
  }, [autoFocus]);

  const borderColor = focused ? theme.colorScheme.primary : theme.colorScheme.outline;
  const labelColor = focused ? theme.colorScheme.primary : theme.isDark ? '#CAC4D0' : '#49454F';
  const sheetBg = theme.isDark ? AppColors.surfaceDark : palette.bg(Colors.white);

  return (
    <View>
      <View
        style={{
          borderRadius: radius,
          borderWidth: focused ? 2 : 1,
          borderColor,
          paddingHorizontal: focused ? 11 : 12,
          justifyContent: 'center',
          minHeight: 56,
        }}
      >
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={focused ? hint : undefined}
          style={{ fontSize: 16, paddingVertical: 16, paddingHorizontal: 0, color: theme.colorScheme.onSurface }}
        />
      </View>
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 8,
          top: anim.interpolate({ inputRange: [0, 1], outputRange: [16, -9] }),
          paddingHorizontal: 4,
          backgroundColor: sheetBg,
        }}
      >
        <Animated.Text
          style={{
            fontFamily: 'Poppins_400Regular',
            color: labelColor,
            fontSize: anim.interpolate({ inputRange: [0, 1], outputRange: [16, 12] }),
          }}
        >
          {label}
        </Animated.Text>
      </Animated.View>
    </View>
  );
}

function SavedAddressesListSheet({
  addresses,
  onAdd,
}: {
  addresses: AddressModel[];
  onAdd: () => void;
}) {
  const theme = useAppTheme();
  const { height } = useWindowDimensions();
  const subColor = theme.isDark ? '#CAC4D0' : '#49454F';
  return (
    <View style={{ maxHeight: height * 0.75 }}>
      <ScrollView contentContainerStyle={{ paddingTop: 20, paddingHorizontal: 20, paddingBottom: 12 }}>
        <Text style={{ fontSize: 18, fontWeight: '900' }}>
          {`Saved addresses (${addresses.length})`}
        </Text>
        <View style={{ height: 8 }} />
        {addresses.map((a, i) => (
          <View key={a.id || i} style={{ minHeight: 72, paddingVertical: 8, flexDirection: 'row', alignItems: 'center' }}>
            <Icon name={a.isDefault ? 'check_circle_rounded' : 'location_on_outlined'} color={AppColors.primary} size={24} />
            <View style={{ width: 16 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: theme.colorScheme.onSurface }}>
                {a.title.length > 0 ? a.title : a.type}
              </Text>
              <Text numberOfLines={2} style={{ fontSize: 14, color: subColor }}>
                {a.fullAddress}
              </Text>
            </View>
            {a.isDefault && (
              <>
                <View style={{ width: 16 }} />
                <Text style={{ fontSize: 11, fontWeight: '500', color: subColor }}>Default</Text>
              </>
            )}
          </View>
        ))}
        {(
          <Pressable
            onPress={onAdd}
            style={{
              alignSelf: 'flex-start',
              height: 40,
              paddingLeft: 12,
              paddingRight: 16,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Icon name="add_location_alt_outlined" size={18} color={theme.colorScheme.primary} />
            <View style={{ width: 8 }} />
            <Text style={{ fontSize: 14, fontWeight: '500', color: theme.colorScheme.primary }}>Add a new address</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Material date picker (showDatePicker) — themed with primary / white / black
// ---------------------------------------------------------------------------

const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/// RN: no native date picker package in the project, so Flutter's Material
/// calendar date picker dialog is drawn here (calendar + year grid).
function MaterialDatePicker({
  initialDate,
  firstDate,
  lastDate,
  onCancel,
  onOk,
}: {
  initialDate: Date;
  firstDate: Date;
  lastDate: Date;
  onCancel: () => void;
  onOk: (d: Date) => void;
}) {
  const primary = AppColors.primary;
  const onSurface = '#000000';
  const variant = '#49454F';
  const [selected, setSelected] = useState(initialDate);
  const [month, setMonth] = useState(new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));
  const [yearMode, setYearMode] = useState(false);
  const today = new Date();

  const firstMonth = new Date(firstDate.getFullYear(), firstDate.getMonth(), 1);
  const lastMonth = new Date(lastDate.getFullYear(), lastDate.getMonth(), 1);
  const canPrev = month > firstMonth;
  const canNext = month < lastMonth;

  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const leading = month.getDay();
  const cells: Array<number | null> = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const years: number[] = [];
  for (let y = firstDate.getFullYear(); y <= lastDate.getFullYear(); y++) years.push(y);

  return (
    <View style={{ width: 328, backgroundColor: '#FFFFFF', borderRadius: 28, overflow: 'hidden', elevation: 6 }}>
      {/* Header */}
      <View style={{ paddingTop: 16, paddingLeft: 24, paddingRight: 12, paddingBottom: 12 }}>
        <Text style={{ fontSize: 14, fontWeight: '500', color: variant }}>Select date</Text>
        <View style={{ height: 36 }} />
        <Text style={{ fontSize: 32, color: onSurface }}>
          {`${WEEKDAYS_SHORT[selected.getDay()]}, ${MONTHS_SHORT[selected.getMonth()]} ${selected.getDate()}`}
        </Text>
      </View>
      <View style={{ height: 1, backgroundColor: '#CAC4D0' }} />

      {/* Month / year row */}
      <View style={{ height: 52, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4 }}>
        <Pressable
          onPress={() => setYearMode(!yearMode)}
          style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, height: 40 }}
        >
          <Text style={{ fontSize: 14, fontWeight: '500', color: variant }}>
            {`${MONTHS_LONG[month.getMonth()]} ${month.getFullYear()}`}
          </Text>
          <Icon name={yearMode ? 'arrow_drop_up' : 'arrow_drop_down'} size={24} color={variant} />
        </Pressable>
        <View style={{ flex: 1 }} />
        {!yearMode && (
          <>
            <Pressable
              disabled={!canPrev}
              onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
              style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="chevron_left" size={24} color={canPrev ? variant : withAlpha(variant, 0.38)} />
            </Pressable>
            <Pressable
              disabled={!canNext}
              onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="chevron_right" size={24} color={canNext ? variant : withAlpha(variant, 0.38)} />
            </Pressable>
          </>
        )}
      </View>

      {yearMode ? (
        <ScrollView
          style={{ height: 288 }}
          contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12 }}
          contentOffset={{ x: 0, y: Math.max(0, Math.floor((month.getFullYear() - firstDate.getFullYear()) / 3) * 52 - 104) }}
        >
          {years.map((y) => {
            const isSel = y === month.getFullYear();
            return (
              <Pressable
                key={y}
                onPress={() => {
                  let m = new Date(y, month.getMonth(), 1);
                  if (m > lastMonth) m = lastMonth;
                  if (m < firstMonth) m = firstMonth;
                  setMonth(m);
                  setYearMode(false);
                }}
                style={{ width: '33.33%', height: 52, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  style={{
                    width: 72,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: isSel ? primary : 'transparent',
                    borderWidth: !isSel && y === today.getFullYear() ? 1 : 0,
                    borderColor: primary,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontSize: 16, color: isSel ? '#FFFFFF' : y === today.getFullYear() ? primary : variant }}>
                    {`${y}`}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <View style={{ paddingHorizontal: 12 }}>
          <View style={{ flexDirection: 'row' }}>
            {WEEKDAY_INITIALS.map((d, i) => (
              <View key={i} style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 16, color: onSurface }}>{d}</Text>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', minHeight: 288 }}>
            {cells.map((d, i) => {
              if (d == null) return <View key={i} style={{ width: `${100 / 7}%`, height: 48 }} />;
              const date = new Date(month.getFullYear(), month.getMonth(), d);
              const disabled = date < new Date(firstDate.getFullYear(), firstDate.getMonth(), firstDate.getDate()) || date > lastDate;
              const isSel = sameDay(date, selected);
              const isToday = sameDay(date, today);
              return (
                <Pressable
                  key={i}
                  disabled={disabled}
                  onPress={() => setSelected(date)}
                  style={{ width: `${100 / 7}%`, height: 48, alignItems: 'center', justifyContent: 'center' }}
                >
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      backgroundColor: isSel ? primary : 'transparent',
                      borderWidth: !isSel && isToday ? 1 : 0,
                      borderColor: primary,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 16,
                        color: isSel
                          ? '#FFFFFF'
                          : disabled
                            ? withAlpha(onSurface, 0.38)
                            : isToday
                              ? primary
                              : onSurface,
                      }}
                    >
                      {`${d}`}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {/* Actions */}
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'flex-end',
          paddingHorizontal: 12,
          paddingBottom: 12,
          paddingTop: 4,
        }}
      >
        <Pressable onPress={onCancel} style={{ height: 40, paddingHorizontal: 12, justifyContent: 'center' }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: primary }}>Cancel</Text>
        </Pressable>
        <View style={{ width: 8 }} />
        <Pressable onPress={() => onOk(selected)} style={{ height: 40, paddingHorizontal: 12, justifyContent: 'center' }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: primary }}>OK</Text>
        </Pressable>
      </View>
    </View>
  );
}
