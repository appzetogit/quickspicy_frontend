import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { h, r, sp, w } from '../../../ui/screen_util';
import { useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { ReferralAudioPlayer } from '../../../core/utils/referral_audio_player';
import type { ReferralDetails, ReferralInvite } from '../../../data/models/wallet_model';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { backOr } from '../../navigation/back_navigation';
import { SkeletonBanner } from '../../common_widgets/skeleton_loading';
import { referralDetailsProvider } from '../viewmodels/referral_viewmodel';
import { ReferEarnBackground } from '../widgets/refer_earn_background';
import { ReferralTicketCard } from '../widgets/referral_ticket_card';

// Ticket feeds out for a steady 4s (like an ATM receipt), then a quick 500ms
// settle/bounce once it's fully out.
const PRINT_MS = 4000;
const SETTLE_MS = 500;
const TOTAL_MS = PRINT_MS + SETTLE_MS;
const PRINT_END_FRACTION = PRINT_MS / TOTAL_MS;

const REJECT_REASONS: Record<string, string> = {
  limit_reached: 'Limit reached',
  reward_disabled: 'No reward then',
  limit_disabled: 'No reward then',
  referral_disabled: 'Referrals paused',
};

function StatusChip({ partner }: { partner: ReferralInvite }) {
  let color: string;
  let text: string;
  const statusLower = partner.status.toLowerCase();
  if (statusLower === 'credited') {
    color = Colors.green;
    text = partner.earnedAmount > 0 ? `Earned ₹${partner.earnedAmount.toFixed(0)}` : 'Credited';
  } else if (statusLower === 'rejected') {
    color = Colors.grey;
    // The server sends a reason code ("limit_reached"), not copy.
    text = REJECT_REASONS[partner.reason ?? ''] ?? 'Not eligible';
  } else {
    color = Colors.amber;
    text = 'Pending';
  }
  return (
    <View
      style={{
        paddingHorizontal: w(8),
        paddingVertical: h(4),
        backgroundColor: withAlpha(color, 0.2),
        borderWidth: 1,
        borderColor: withAlpha(color, 0.5),
        borderRadius: r(12),
      }}
    >
      <Text style={{ color, fontSize: sp(10), fontWeight: '700' }}>{text}</Text>
    </View>
  );
}

export function ReferralScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const detailsAsync = useWatch(referralDetailsProvider);

  const [isPrintingStarted, setIsPrintingStarted] = useState(false);
  const [isButtonPressed, setIsButtonPressed] = useState(false);
  const controller = useRef(new Animated.Value(0)).current;
  const buttonScale = useRef(new Animated.Value(1)).current;
  const [blurSigma, setBlurSigma] = useState(10);
  const mounted = useRef(true);

  const ticketWidth = w(260);
  const ticketHeight = ticketWidth / ReferralTicketCard.aspectRatio;

  // 1. Ticket feeding out of the slot at a steady mechanical pace.
  const printAnimation = controller.interpolate({
    inputRange: [0, PRINT_END_FRACTION],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  // 2. Ticket scaling up slightly once it's fully out (settle bounce).
  const scaleAnimation = controller.interpolate({
    inputRange: [PRINT_END_FRACTION, 1],
    outputRange: [1, 1.05],
    extrapolate: 'clamp',
    easing: Easing.inOut(Easing.ease),
  });

  useEffect(() => {
    mounted.current = true;
    void new ReferralAudioPlayer().init();
    // The ticket stays blurred while it's still feeding out (sigma (1 - p) * 10).
    const id = controller.addListener(({ value }) => {
      const p = Math.min(1, value / PRINT_END_FRACTION);
      const sigma = Math.round((1 - p) * 10);
      setBlurSigma((s) => (s === sigma ? s : sigma));
    });
    return () => {
      mounted.current = false;
      controller.removeListener(id);
      controller.stopAnimation();
      void new ReferralAudioPlayer().stop();
    };
  }, [controller]);

  useEffect(() => {
    Animated.timing(buttonScale, {
      toValue: isButtonPressed ? 0.88 : 1.0,
      duration: 120,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start();
  }, [isButtonPressed, buttonScale]);

  const startPrinting = (_details: ReferralDetails) => {
    Haptics.medium();
    void new ReferralAudioPlayer().playOnce();
    setIsPrintingStarted(true);
    Animated.timing(controller, { toValue: 1, duration: TOTAL_MS, easing: Easing.linear, useNativeDriver: false }).start(
      ({ finished }) => {
        if (!finished) return;
        // Give the user a beat to see the finished ticket before moving to the
        // dedicated result page.
        setTimeout(() => {
          if (mounted.current) void router.push('/refer-earn/ticket');
        }, 700);
      },
    );
  };

  const body = detailsAsync.when({
    data: (details: ReferralDetails) => {
      // No '100' stand-in: with no reward configured the app would promise an
      // amount nobody would ever be paid. The copy drops the amount instead.
      const hasReward = details.rewardAmount > 0;
      const rewardAmountStr = details.rewardAmount.toFixed(0);
      const totalEarnedStr = details.totalEarnings.toFixed(0);
      const totalInvited = details.totalInvited > 0 ? details.totalInvited : details.referralCount;

      return (
        <ScrollView>
          <View style={{ alignItems: 'center' }}>
            <View style={{ height: h(20) }} />
            <Icon name="people_alt_outlined" color={Colors.grey} size={20} />
            <View style={{ height: h(8) }} />
            <Text style={{ color: Colors.white, fontSize: sp(22), fontWeight: '700' }}>
              {hasReward ? `Invite a friend, earn ₹${rewardAmountStr}` : 'Invite a friend'}
            </Text>
            <View style={{ height: h(8) }} />
            <View style={{ paddingHorizontal: w(20) }}>
              <Text style={{ textAlign: 'center', color: '#BDBDBD', fontSize: sp(14) }}>
                {hasReward
                  ? `Earn ₹${rewardAmountStr} when your friend signs up with your code!`
                  : 'Share your code with friends and family.'}
              </Text>
            </View>
            <View style={{ height: h(12) }} />
            <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
              <Text style={{ color: '#69F0AE', fontSize: sp(14), fontWeight: '700' }}>{`Earned: ₹${totalEarnedStr}`}</Text>
              <View style={{ width: w(16) }} />
              <Text style={{ color: Colors.white70, fontSize: sp(14) }}>{`${totalInvited} referrals`}</Text>
            </View>
            <View style={{ height: h(30) }} />

            {/* Main printer animation area */}
            <View style={{ height: h(400), alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
              <Animated.View style={{ transform: [{ scale: scaleAnimation }] }}>
                <View style={{ width: w(320), height: h(380) }}>
                  {/* 1. The white printer base */}
                  <View style={{ width: w(320), height: h(380), backgroundColor: palette.bg(Colors.white), borderRadius: r(24), alignItems: 'center' }}>
                    <View style={{ height: h(20) }} />
                    <View
                      style={{
                        alignSelf: 'stretch',
                        paddingHorizontal: w(20),
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <View style={{ width: r(12), height: r(12), borderRadius: r(6), backgroundColor: AppColors.primary }} />
                      <Text style={{ textAlign: 'right', color: Colors.grey, fontWeight: '700', lineHeight: sp(12) * 1.1, fontSize: sp(12) }}>
                        {'quick spicy\nrewards'}
                      </Text>
                    </View>
                    <View style={{ height: h(40) }} />
                    {/* The slot the ticket prints out of */}
                    <View
                      style={{
                        height: h(15),
                        width: w(280),
                        backgroundColor: Colors.grey300,
                        borderRadius: r(10),
                        alignItems: 'center',
                        justifyContent: 'center',
                        shadowColor: '#000',
                        shadowOpacity: 0.26,
                        shadowRadius: 2.5,
                        shadowOffset: { width: 0, height: 5 },
                        elevation: 3,
                      }}
                    >
                      <View style={{ height: h(4), width: w(270), backgroundColor: palette.bg(Colors.black87) }} />
                    </View>
                  </View>

                  {/* 2. The animated ticket — blurred while it's still feeding
                      out, then sharp once fully printed. */}
                  <View pointerEvents="none" style={{ position: 'absolute', top: h(110), left: 0, right: 0, alignItems: 'center' }}>
                    <Animated.View
                      style={{
                        width: ticketWidth,
                        height: printAnimation.interpolate({ inputRange: [0, 1], outputRange: [0, ticketHeight] }),
                        overflow: 'hidden',
                      }}
                    >
                      {/* RN: ImageFilter.blur → CSS blur filter (Android, new arch); elsewhere the ticket prints sharp. */}
                      <View style={blurSigma > 0 ? ({ filter: [{ blur: blurSigma }] } as any) : undefined}>
                        <ReferralTicketCard width={ticketWidth} height={ticketHeight} />
                      </View>
                    </Animated.View>
                  </View>

                  {/* 3. Tap-to-create button (gone once tapped) */}
                  {!isPrintingStarted && (
                    <View style={{ position: 'absolute', top: h(200), left: 0, right: 0, alignItems: 'center' }}>
                      <Pressable
                        onPressIn={() => setIsButtonPressed(true)}
                        onPressOut={() => setIsButtonPressed(false)}
                        onPress={() => startPrinting(details)}
                      >
                        <Animated.View style={{ alignItems: 'center', transform: [{ scale: buttonScale }] }}>
                          <View
                            style={{
                              width: r(120),
                              height: r(120),
                              borderRadius: r(60),
                              backgroundColor: AppColors.primary,
                              borderWidth: w(10),
                              borderColor: Colors.white24,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Icon name="touch_app" color={Colors.white} size={sp(50)} />
                          </View>
                          <View style={{ height: h(20) }} />
                          <Text style={{ color: AppColors.primary, fontWeight: '700', letterSpacing: 1.2, fontSize: sp(13) }}>
                            TAP TO CREATE
                          </Text>
                        </Animated.View>
                      </Pressable>
                    </View>
                  )}
                </View>
              </Animated.View>
            </View>

            {/* Invited Friends List */}
            {details.invitedFriends.length > 0 && (
              <View style={{ alignSelf: 'stretch' }}>
                <View style={{ height: h(40) }} />
                <View style={{ paddingHorizontal: w(20), flexDirection: 'row' }}>
                  <Text style={{ color: Colors.white, fontSize: sp(18), fontWeight: '700' }}>Invited Friends</Text>
                </View>
                <View style={{ height: h(16) }} />
                {details.invitedFriends.map((partner: ReferralInvite, index: number) => (
                  <View
                    key={index}
                    style={{
                      marginHorizontal: w(20),
                      marginVertical: h(6),
                      padding: r(12),
                      backgroundColor: withAlpha(palette.bg(Colors.white), 0.05),
                      borderRadius: r(12),
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <View>
                      <Text style={{ color: Colors.white, fontSize: sp(16), fontWeight: '700' }}>
                        {partner.name.length > 0 ? partner.name : partner.phone}
                      </Text>
                      <View style={{ height: h(4) }} />
                      <Text style={{ color: Colors.grey, fontSize: sp(12) }}>{partner.phone.length > 0 ? partner.phone : 'Friend'}</Text>
                    </View>
                    <StatusChip partner={partner} />
                  </View>
                ))}
              </View>
            )}

            <View style={{ height: h(40) }} />
          </View>
        </ScrollView>
      );
    },
    loading: () => (
      <View style={{ padding: 20 }}>
        <SkeletonBanner height={380} />
      </View>
    ),
    error: (e: unknown) => (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: Colors.red }}>{`Error: ${e}`}</Text>
      </View>
    ),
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
        <ReferEarnBackground>{body}</ReferEarnBackground>
      </View>
    </View>
  );
}
