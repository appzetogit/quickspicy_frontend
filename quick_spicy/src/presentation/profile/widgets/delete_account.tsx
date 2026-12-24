import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, View, useWindowDimensions, type TextInput as RNTextInput } from 'react-native';
import { read } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { showDialog } from '../../../ui/overlay';
import { Text, TextInput } from '../../../ui/Text';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { AppSnackbar } from '../../common_widgets/app_snackbar';

/**
 * Asks, then deletes the account. True once it is gone: the server keeps past
 * orders for billing but the account can never sign in again; the number can
 * be used to sign up fresh.
 */
export async function confirmDeleteAccount(): Promise<boolean> {
  Haptics.medium();
  const confirmed = await showDialog<boolean>({
    useDefaultContainer: false,
    builder: (close) => <DeleteAccountDialog close={close} />,
  });
  if (confirmed !== true) return false;
  Keyboard.dismiss();
  const vm = read(authViewModelProvider.notifier);
  const ok = await vm.deleteAccount();
  if (ok) AppSnackbar.info('Your account has been deleted');
  else AppSnackbar.error(vm.lastError ?? 'Could not delete the account. Please try again.');
  return ok;
}

/// The type-DELETE confirmation, as its own component so the field's state
/// lives and dies with the dialog.
function DeleteAccountDialog({ close }: { close: (result?: any) => void }) {
  const theme = useAppTheme();
  const palette = usePalette();
  const { height } = useWindowDimensions();
  const [typed, setTyped] = useState('');
  const inputRef = useRef<RNTextInput>(null);
  const [focused, setFocused] = useState(false);
  const canDelete = typed.trim().toUpperCase() === 'DELETE';

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, []);

  const onSurface = theme.colorScheme.onSurface;
  const bodyColor = theme.isDark ? '#CAC4D0' : '#49454F';

  return (
    <View
      style={{
        backgroundColor: theme.isDark ? '#2B2930' : '#FFFFFF',
        borderRadius: 16,
        marginHorizontal: 40,
        minWidth: 280,
        maxHeight: height * 0.8,
        elevation: 6,
        overflow: 'hidden',
      }}
    >
      {/* The autofocused field opens the keyboard, which leaves the dialog
          shorter than its own content — so it scrolls. */}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24 }}>
        <Text style={{ fontSize: 24, fontWeight: '800', color: onSurface }}>Delete your account?</Text>
        <View style={{ height: 16 }} />
        <Text style={{ fontSize: 14, color: bodyColor }}>
          Your profile, addresses and saved details will be removed and you will be signed out everywhere. Past orders
          stay in our records for billing. You can sign up again later with the same number.
        </Text>
        <View style={{ height: 12 }} />
        <Text style={{ fontSize: 14, color: bodyColor }}>Type DELETE to confirm</Text>
        <View style={{ height: 6 }} />
        <TextInput
          ref={inputRef}
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder="DELETE"
          style={{
            fontSize: 16,
            color: onSurface,
            paddingHorizontal: 12,
            paddingVertical: 16,
            borderRadius: 4,
            borderWidth: focused ? 2 : 1,
            borderColor: focused ? theme.colorScheme.primary : theme.colorScheme.outline,
          }}
        />
        <View style={{ height: 24 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' }}>
          <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, height: 40, justifyContent: 'center' }}>
            <Text style={{ fontSize: 14, fontWeight: '500', color: theme.colorScheme.primary }}>Cancel</Text>
          </Pressable>
          <View style={{ width: 8 }} />
          <Pressable
            onPress={canDelete ? () => close(true) : undefined}
            disabled={!canDelete}
            style={{
              backgroundColor: canDelete ? palette.bg('#EF4444') : withAlpha(onSurface, 0.12),
              borderRadius: 20,
              paddingHorizontal: 24,
              height: 40,
              justifyContent: 'center',
              elevation: canDelete ? 1 : 0,
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: '500', color: Colors.white }}>Delete</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
