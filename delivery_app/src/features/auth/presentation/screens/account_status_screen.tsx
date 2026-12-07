import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, sp, w } from '../../../../ui/screen_util';
import { useWatch, useProviderRef } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { AppColors } from '../../../../core/theme/app_colors';
import { authControllerProvider } from '../../application/auth_controller';
import { AuthPendingApproval } from '../../application/auth_state';
import { AuthPrimaryButton } from '../widgets/auth_widgets';

export function AccountStatusScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [isChecking, setIsChecking] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const refreshStatus = async () => {
    setIsChecking(true);
    await ref.read(authControllerProvider.notifier).checkAuthStatus();
    if (mounted.current) setIsChecking(false);
  };

  const authState = useWatch(authControllerProvider);
  const isRejected = authState instanceof AuthPendingApproval && authState.isRejected;
  const rejectionReason = authState instanceof AuthPendingApproval ? authState.rejectionReason : null;
  const bodyColor = theme.textTheme.bodyMedium.color as string | undefined;
  const accent = isRejected ? AppColors.error : AppColors.primary;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.scaffoldBackgroundColor,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
        paddingHorizontal: w(28),
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: w(96),
          height: w(96),
          borderRadius: w(48),
          backgroundColor: withAlpha(accent, 0.12),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={isRejected ? 'cancel_rounded' : 'hourglass_top_rounded'} color={accent} size={sp(48)} />
      </View>
      <View style={{ height: h(28) }} />
      <Text style={{ fontSize: sp(22), fontWeight: 'bold', textAlign: 'center' }}>
        {isRejected ? 'Application Rejected' : 'Application Under Review'}
      </Text>
      <View style={{ height: h(12) }} />
      <Text
        style={{
          fontSize: sp(14),
          lineHeight: sp(14) * 1.5,
          textAlign: 'center',
          color: bodyColor ? withAlpha(bodyColor, 0.75) : undefined,
        }}
      >
        {isRejected
          ? rejectionReason != null && rejectionReason.length > 0
            ? rejectionReason
            : 'Your application was not approved. Please contact support for details.'
          : 'Our team is reviewing your documents. This usually takes 24-48 hours. We will notify you once approved.'}
      </Text>
      <View style={{ height: h(36) }} />
      <AuthPrimaryButton label="Refresh Status" isLoading={isChecking} onPressed={refreshStatus} />
      <View style={{ height: h(14) }} />
      <Pressable
        onPress={() => void ref.read(authControllerProvider.notifier).logout()}
        style={{ paddingHorizontal: 12, paddingVertical: 8 }}
      >
        <Text style={{ fontSize: sp(14), color: Colors.grey }}>Log out</Text>
      </Pressable>
    </View>
  );
}
