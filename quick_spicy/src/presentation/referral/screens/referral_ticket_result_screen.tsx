import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { h, r, sp, w } from '../../../ui/screen_util';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { ReferralDetails } from '../../../data/models/wallet_model';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { Colors } from '../../branding/app_colors';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { SkeletonBanner } from '../../common_widgets/skeleton_loading';
import { backOr } from '../../navigation/back_navigation';
import { referralDetailsProvider } from '../viewmodels/referral_viewmodel';
import { FireParticleShareButton } from '../widgets/fire_particle_share_button';
import { ReferEarnBackground } from '../widgets/refer_earn_background';
import { ReferralTicketCard } from '../widgets/referral_ticket_card';
import { RotatingTicketBorder } from '../widgets/rotating_ticket_border';

/**
 * The dedicated "here's your ticket" page shown right after the referral
 * ticket finishes printing — just the ticket and the share button.
 */
export function ReferralTicketResultScreen() {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const detailsAsync = useWatch(referralDetailsProvider);
  const user = useWatch(authViewModelProvider).value;

  const ticketWidth = w(240);
  const ticketHeight = ticketWidth / ReferralTicketCard.aspectRatio;

  // 450ms entry: scale 0.9 → 1 (easeOutBack), fade 0 → 1 (easeIn).
  const entry = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(entry, { toValue: 1, duration: 450, easing: Easing.linear, useNativeDriver: true }).start();
  }, [entry]);
  const scale = entry.interpolate({
    inputRange: [0, 1],
    outputRange: [0.9, 1.0],
    easing: Easing.out(Easing.back(1.70158)),
  });
  const fade = entry.interpolate({ inputRange: [0, 1], outputRange: [0, 1], easing: Easing.in(Easing.ease) });

  const shareTicket = () => {
    const details: ReferralDetails | undefined = ref.read(referralDetailsProvider).value;
    const u = ref.read(authViewModelProvider).value;
    const code: string = details != null && details.referralCode.length > 0 ? details.referralCode : (u?.referralCode ?? '');
    const rewardStr = details != null && details.rewardAmount > 0 ? `₹${details.rewardAmount.toFixed(0)}` : '';

    const msg =
      details != null && details.shareText.length > 0
        ? details.shareText
        : details != null && details.referralLink.length > 0
          ? rewardStr.length === 0
            ? `Join me on Quick Spicy! ${details.referralLink}`
            : `Join me on Quick Spicy! ${details.referralLink}`
          : `Join Quick Spicy as a user. Use my referral code: ${code}`;

    Haptics.medium();
    void Share.share({ message: msg });
  };

  const body = detailsAsync.when({
    loading: () => (
      <View style={{ padding: 20 }}>
        <SkeletonBanner height={300} />
      </View>
    ),
    error: (e: unknown) => (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: Colors.red }}>{`Error: ${e}`}</Text>
      </View>
    ),
    data: (details: ReferralDetails) => {
      const code: string = details.referralCode.length > 0 ? details.referralCode : (user?.referralCode ?? '');
      // See referral_screen: no invented reward amount.
      // The server caps rewarded referrals (referralLimit); never promise "every".
      const limit = details.referralLimit;
      const limitReached = limit > 0 && details.referralCount >= limit;
      const hasReward = details.rewardAmount > 0 && !limitReached;
      const rewardAmountStr = details.rewardAmount.toFixed(0);
      const upTo = limit > 0 ? ` (up to ${limit} friends)` : '';

      return (
        <View style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ height: h(20) }} />
          <Icon name="people_alt_outlined" color={Colors.grey} size={20} />
          <View style={{ height: h(8) }} />
          <Text style={{ color: Colors.white, fontSize: sp(22), fontWeight: '700' }}>
            {hasReward ? `Earn ₹${rewardAmountStr} per friend` : 'Share your referral code'}
          </Text>
          <View style={{ height: h(8) }} />
          <View style={{ paddingHorizontal: w(20) }}>
            <Text style={{ textAlign: 'center', color: '#BDBDBD', fontSize: sp(14) }}>
              {hasReward
                ? `When a new friend signs up with your code${upTo}.`
                : limitReached
                  ? `You've reached the ${limit}-friend reward limit.`
                  : 'Invite friends to Quick Spicy with your code.'}
            </Text>
          </View>

          {/* Ticket — tilted, with a rotating glow tracing its edge. */}
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View style={{ opacity: fade, transform: [{ scale }] }}>
              <View style={{ transform: [{ rotate: '-0.09rad' }] }}>
                <RotatingTicketBorder width={ticketWidth} height={ticketHeight} notch={r(14)}>
                  <ReferralTicketCard width={ticketWidth} height={ticketHeight} />
                </RotatingTicketBorder>
              </View>
            </Animated.View>
          </View>

          {/* Share button */}
          <View style={{ paddingBottom: h(24), alignItems: 'center' }}>
            <FireParticleShareButton onPressed={shareTicket} />
            {code.length > 0 && (
              <>
                <View style={{ height: h(8) }} />
                <Pressable
                  onPress={() => {
                    void Clipboard.setStringAsync(code);
                    Haptics.light();
                    AppSnackbar.success(`Code ${code} copied!`);
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, height: 40 }}
                >
                  <Icon name="copy" color={Colors.white} size={16} />
                  <View style={{ width: 8 }} />
                  <Text style={{ color: Colors.white, fontSize: 14, fontWeight: '500' }}>{`Copy code: ${code}`}</Text>
                </Pressable>
              </>
            )}
            <View style={{ height: h(8) }} />
            <Text style={{ textAlign: 'center', color: '#BDBDBD', fontSize: sp(12) }}>
              {hasReward
                ? `You earn ₹${rewardAmountStr} for each new\nfriend who signs up${upTo}`
                : 'Share your code with friends and family.'}
            </Text>
          </View>
        </View>
      );
    },
  });

  return (
    <View style={{ flex: 1, backgroundColor: ReferEarnBackground.solid }}>
      {/* AppBar */}
      <View style={{ paddingTop: insets.top }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable onPress={() => backOr()} style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="arrow_back" color={Colors.white} size={24} />
          </Pressable>
          <View style={{ position: 'absolute', left: 72, right: 72, alignItems: 'center' }} pointerEvents="none">
            <Text numberOfLines={1} style={{ color: Colors.white, fontSize: sp(16), fontWeight: '600' }}>
              Refer & earn
            </Text>
          </View>
        </View>
      </View>
      <View style={{ flex: 1 }}>
        <ReferEarnBackground>
          <View style={{ flex: 1, paddingBottom: insets.bottom }}>{body}</View>
        </ReferEarnBackground>
      </View>
    </View>
  );
}
