import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppConstants } from '../../../../core/constants/app_constants';
import { AppColors } from '../../../../core/theme/app_colors';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { authControllerProvider } from '../../../auth/application/auth_controller';
import { AuthAuthenticated } from '../../../auth/application/auth_state';
import { profileRepositoryProvider } from '../../data/profile_repository';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { showModalBottomSheet, showSnackBar } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Text, TextInput } from '../../../../ui/Text';

type ImageSource = 'camera' | 'gallery';

/**
 * Lets a rider change what the server lets them change: photo, name and
 * address. Phone and email are shown but locked — phone is how they sign in,
 * and the server does not accept an email change here. Vehicle and licence
 * details are left out: they were verified at KYC.
 */
export function EditProfileScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const auth = useWatch(authControllerProvider);
  const user = auth instanceof AuthAuthenticated ? auth.user : null;
  const photo = user?.profilePhoto;

  // initState: seeded once from the signed-in partner.
  const [initial] = useState(() => {
    const a = ref.read(authControllerProvider);
    const u = a instanceof AuthAuthenticated ? a.user : null;
    return { name: u?.name ?? '', address: u?.address ?? '', city: u?.city ?? '', state: u?.state ?? '' };
  });
  const [name, setName] = useState(initial.name);
  const [address, setAddress] = useState(initial.address);
  const [city, setCity] = useState(initial.city);
  const [stateText, setStateText] = useState(initial.state);
  const [nameError, setNameError] = useState<string | null>(null);

  /** A newly picked photo, not yet uploaded. */
  const [newPhoto, setNewPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [saving, setSaving] = useState(false);
  const mounted = React.useRef(true);
  React.useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const validateName = (v: string): string | null => {
    const n = v.trim();
    if (n.length === 0) return 'Enter your name';
    if (n.length < 2) return 'Name is too short';
    return null;
  };

  const pickPhoto = async () => {
    const source = await showModalBottomSheet<ImageSource>({
      builder: (close) => (
        <View style={{ paddingBottom: insets.bottom }}>
          <SheetTile icon="photo_camera_outlined" title="Take a photo" onTap={() => close('camera')} />
          <SheetTile icon="photo_library_outlined" title="Choose from gallery" onTap={() => close('gallery')} />
        </View>
      ),
    });
    if (source == null) return;
    // Square crop + JPEG quality 0.5 keeps a camera frame to a few hundred kB
    // (expo-image-picker has no maxWidth and image-manipulator isn't
    // installed). Sent as a multipart file, never base64 JSON.
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.5,
      allowsEditing: true,
      aspect: [1, 1],
    };
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const res =
      source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const picked = res.canceled ? null : res.assets[0];
    if (picked != null && mounted.current) setNewPhoto(picked);
  };

  const save = async () => {
    const err = validateName(name);
    setNameError(err);
    if (saving || err != null) return;
    setSaving(true);
    const repo = ref.read(profileRepositoryProvider);

    let error: string | null = null;
    const result = await repo.updateProfileWithPhoto(
      {
        name: name.trim(),
        address: address.trim(),
        city: city.trim(),
        state: stateText.trim(),
      },
      newPhoto?.uri ?? null,
    );
    result.when({ success: () => {}, failure: (e) => (error = e.message) });

    if (!mounted.current) return;
    if (error != null) {
      setSaving(false);
      showSnackBar({ message: error });
      return;
    }
    await ref.read(authControllerProvider.notifier).refreshProfile();
    if (!mounted.current) return;
    showSnackBar({ message: 'Profile updated' });
    router.pop();
  };

  const hasRemotePhoto = photo != null && photo.length > 0;

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      <View
        style={{
          paddingTop: insets.top,
          height: 56 + insets.top,
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: theme.appBar.backgroundColor,
        }}
      >
        <Pressable onPress={() => router.pop()} hitSlop={8} style={{ width: 56, alignItems: 'center' }}>
          <Icon name="arrow_back" color={theme.appBar.foregroundColor} />
        </Pressable>
        <Text numberOfLines={1} style={[theme.appBar.titleStyle, { flex: 1 }]}>
          Edit Profile
        </Text>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: w(20), paddingBottom: w(20) + insets.bottom }}
      >
        <View style={{ alignItems: 'center' }}>
          <Pressable onPress={saving ? undefined : pickPhoto}>
            <View
              style={{
                width: r(96),
                height: r(96),
                borderRadius: r(48),
                backgroundColor: theme.isDark ? AppColors.darkSurfaceVariant : '#E2E8F0',
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {newPhoto != null ? (
                <Image source={{ uri: newPhoto.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
              ) : hasRemotePhoto ? (
                <Image
                  source={{ uri: AppConstants.resolveMediaUrl(photo) }}
                  style={{ width: '100%', height: '100%' }}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                />
              ) : (
                <Icon name="person_rounded" size={sp(48)} color={Colors.grey} />
              )}
            </View>
            <View
              style={{
                position: 'absolute',
                bottom: 0,
                right: 0,
                width: r(32),
                height: r(32),
                borderRadius: r(16),
                backgroundColor: AppColors.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="camera_alt_rounded" size={sp(16)} color={Colors.white} />
            </View>
          </Pressable>
        </View>
        <View style={{ height: h(8) }} />
        <View style={{ alignItems: 'center' }}>
          <Pressable
            onPress={saving ? undefined : pickPhoto}
            style={{ paddingHorizontal: 12, minHeight: 40, justifyContent: 'center' }}
          >
            <Text
              style={{
                fontSize: 14,
                fontWeight: '500',
                color: saving ? withAlpha(theme.colorScheme.onSurface, 0.38) : theme.primaryColor,
              }}
            >
              Change photo
            </Text>
          </Pressable>
        </View>
        <View style={{ height: h(12) }} />
        <OutlinedField
          label="Full name"
          value={name}
          onChangeText={(v) => {
            setName(v);
            if (nameError != null) setNameError(validateName(v));
          }}
          enabled={!saving}
          error={nameError}
        />
        <OutlinedField label="Phone" value={user?.phone ?? ''} enabled={false} locked />
        {(user?.email ?? '').length > 0 && (
          <OutlinedField label="Email" value={user!.email!} enabled={false} locked />
        )}
        <OutlinedField label="Address" value={address} onChangeText={setAddress} enabled={!saving} />
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <OutlinedField label="City" value={city} onChangeText={setCity} enabled={!saving} />
          </View>
          <View style={{ width: w(12) }} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <OutlinedField label="State" value={stateText} onChangeText={setStateText} enabled={!saving} />
          </View>
        </View>
        <View style={{ height: h(20) }} />
        <Pressable
          onPress={saving ? undefined : save}
          style={{
            height: h(50),
            borderRadius: h(25),
            backgroundColor: saving ? withAlpha(theme.colorScheme.onSurface, 0.12) : AppColors.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {saving ? (
            <View style={{ width: w(20), height: w(20), alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="small" color={Colors.white} />
            </View>
          ) : (
            <Text style={{ color: Colors.white, fontSize: 14, fontWeight: '500' }}>Save changes</Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

function SheetTile({ icon, title, onTap }: { icon: string; title: string; onTap: () => void }) {
  const theme = useAppTheme();
  return (
    <Pressable
      onPress={onTap}
      style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}
    >
      <Icon name={icon} color={theme.colorScheme.onSurface} />
      <View style={{ width: 16 }} />
      <Text style={{ fontSize: 16, color: theme.colorScheme.onSurface }}>{title}</Text>
    </Pressable>
  );
}

/** TextFormField with an OutlineInputBorder and a floating label. */
function OutlinedField({
  label,
  value,
  onChangeText,
  enabled,
  error,
  locked = false,
}: {
  label: string;
  value: string;
  onChangeText?: (v: string) => void;
  enabled: boolean;
  error?: string | null;
  locked?: boolean;
}) {
  const theme = useAppTheme();
  const [focused, setFocused] = useState(false);
  const hasError = error != null;
  const borderColor = hasError
    ? theme.colorScheme.error
    : !enabled
      ? withAlpha(theme.colorScheme.onSurface, 0.12)
      : focused
        ? theme.primaryColor
        : theme.colorScheme.outline;
  const labelColor = hasError
    ? theme.colorScheme.error
    : !enabled
      ? withAlpha(theme.colorScheme.onSurface, 0.38)
      : focused
        ? theme.primaryColor
        : theme.hintColor;

  return (
    <View style={{ paddingBottom: h(14) }}>
      <View
        style={{
          borderWidth: focused || hasError ? 2 : 1,
          borderColor,
          borderRadius: 4,
          minHeight: 56,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <TextInput
          value={value}
          onChangeText={onChangeText}
          editable={enabled}
          autoCapitalize="words"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{
            flex: 1,
            paddingHorizontal: 12,
            paddingVertical: 16,
            fontSize: 16,
            color: enabled ? theme.colorScheme.onSurface : withAlpha(theme.colorScheme.onSurface, 0.38),
          }}
        />
        {locked && (
          <View style={{ paddingHorizontal: 12 }}>
            <Icon name="lock_outline_rounded" size={18} color={withAlpha(theme.colorScheme.onSurface, 0.38)} />
          </View>
        )}
      </View>
      <Text
        style={{
          position: 'absolute',
          top: -8,
          left: 8,
          paddingHorizontal: 4,
          fontSize: 12,
          color: labelColor,
          backgroundColor: theme.scaffoldBackgroundColor,
        }}
      >
        {label}
      </Text>
      {hasError && (
        <Text style={{ fontSize: 12, color: theme.colorScheme.error, marginTop: 4, marginLeft: 12 }}>{error}</Text>
      )}
    </View>
  );
}
