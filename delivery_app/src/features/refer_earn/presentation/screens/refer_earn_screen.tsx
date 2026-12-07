import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { showSnackBar } from '../../../../ui/overlay';
import { useWatch } from '../../../../core/state/riverpod';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppConstants } from '../../../../core/constants/app_constants';
import { HapticService } from '../../../../core/services/haptic_service';
import { SoundService } from '../../../../core/services/sound_service';
import { AppColors } from '../../../../core/theme/app_colors';
import { referralControllerProvider } from '../../application/referral_controller';
import { InvitedPartner, ReferralStats } from '../../data/models/referral_stats';
import { ReferralTicketCard } from '../widgets/referral_ticket_card';
import { ReferEarnBackground } from '../widgets/refer_earn_background';

// Ticket feeds out for a steady 4s (like an ATM receipt), then a quick
// 500ms settle/bounce once it's fully out.
const _printMs = 4000;
const _settleMs = 500;
const _totalMs = _printMs + _settleMs;
const _printEndFraction = _printMs / _totalMs;

/** Dart `'$e'` for the `Exception(err.message)` thrown by the controller. */
function describeError(e: unknown): string {
  return e instanceof Error ? `Exception: ${e.message}` : String(e);
}

export function ReferEarnScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const statsState = useWatch(referralControllerProvider);

  const ticketWidth = w(260);
  const ticketHeight = ticketWidth / ReferralTicketCard.aspectRatio;

  const [isPrintingStarted, setIsPrintingStarted] = useState(false);
  const [isButtonPressed, setIsButtonPressed] = useState(false);
  const [blur, setBlur] = useState(10);

  const mountedRef = useRef(true);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const controller = useRef(new Animated.Value(0)).current;
  const buttonScale = useRef(new Animated.Value(1)).current;

  // 1. Ticket feeding out of the slot at a steady mechanical pace.
  const printAnimation = controller.interpolate({
    inputRange: [0, _printEndFraction],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  // 2. Ticket scaling up slightly once it's fully out.
  const scaleAnimation = controller.interpolate({
    inputRange: [_printEndFraction, 1],
    outputRange: [1.0, 1.05],
    easing: Easing.inOut(Easing.ease),
    extrapolate: 'clamp',
  });

  useEffect(() => {
    // RN: no view blur (ImageFiltered); the blur sigma (1 - print) * 10 is
    // stepped to whole pixels and applied to the ticket art.
    const id = controller.addListener(({ value }) => {
      const print = Math.min(1, value / _printEndFraction);
      const next = Math.round((1 - print) * 10);
      setBlur((prev) => (prev === next ? prev : next));
    });
    return () => {
      mountedRef.current = false;
      controller.removeListener(id);
      controller.stopAnimation();
      timers.current.forEach(clearTimeout);
      void SoundService.stopEffect();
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

  const startPrinting = (stats: ReferralStats) => {
    if (stats.remainingReferrals <= 0) {
      showSnackBar({ message: 'Referral limit reached' });
      return;
    }

    HapticService.medium();
    void SoundService.playTap('print_tab.mp3');

    // The machine sound starts the instant printing begins, and is capped
    // at 6s regardless of how long the animation/asset actually runs.
    void SoundService.playEffect('referral_ticket_out.mp3');
    timers.current.push(
      setTimeout(() => {
        void SoundService.stopEffect();
      }, 6000),
    );

    setIsPrintingStarted(true);
    Animated.timing(controller, {
      toValue: 1,
      duration: _totalMs,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (!finished) return;
      // Give the user a beat to see the finished ticket before moving to
      // the dedicated result page.
      timers.current.push(
        setTimeout(() => {
          if (mountedRef.current) void router.push('/refer-earn/ticket');
        }, 700),
      );
    });
  };

  const buildStatusChip = (partner: InvitedPartner) => {
    let color: string;
    let text: string;

    if (partner.status === 'credited') {
      color = AppColors.success;
      text = `Earned ₹${partner.earnedAmount}`;
    } else if (partner.status === 'rejected') {
      color = Colors.grey;
      text = partner.reason.length > 0 ? partner.reason : 'Rejected';
    } else {
      color = AppColors.rating;
      if (partner.partnerStatus === 'pending') {
        text = 'Waiting for approval';
      } else {
        text = 'Waiting for first delivery';
      }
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
        <Text style={{ color, fontSize: sp(10), fontWeight: 'bold' }}>{text}</Text>
      </View>
    );
  };

  const buildBody = (stats: ReferralStats | null) => {
    if (stats == null) return null;
    const limitReached = stats.remainingReferrals <= 0;

    return (
      <ScrollView contentContainerStyle={{ alignItems: 'center' }}>
        <View style={{ height: h(20) }} />
        <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
          <Icon name="people_alt_outlined" color={Colors.grey} size={20} />
        </View>
        <View style={{ height: h(8) }} />
        <Text style={{ color: Colors.white, fontSize: sp(22), fontWeight: 'bold' }}>
          {`Invite a rider, earn ₹${stats.rewardAmount}`}
        </Text>
        <View style={{ height: h(8) }} />
        <View style={{ paddingHorizontal: w(20) }}>
          <Text style={{ textAlign: 'center', color: Colors.grey400, fontSize: sp(14) }}>{stats.rewardCondition}</Text>
        </View>
        <View style={{ height: h(12) }} />
        <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
          <Text style={{ color: '#69F0AE', fontSize: sp(14), fontWeight: 'bold' }}>
            {`Earned: ₹${stats.totalReferralEarnings}`}
          </Text>
          <View style={{ width: w(16) }} />
          <Text style={{ color: Colors.white70, fontSize: sp(14) }}>
            {`${stats.referralCount}/${stats.referralLimit} used`}
          </Text>
        </View>
        <View style={{ height: h(30) }} />

        {/* Main animation area */}
        <View style={{ height: h(400), alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={{ width: w(320), height: h(380), transform: [{ scale: scaleAnimation }] }}>
            {/* 1. The white printer base */}
            <View style={{ width: w(320), height: h(380), backgroundColor: Colors.white, borderRadius: r(24) }}>
              <View style={{ height: h(20) }} />
              <View
                style={{
                  paddingHorizontal: w(20),
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <View
                  style={{ width: r(12), height: r(12), borderRadius: r(6), backgroundColor: theme.primaryColor }}
                />
                <Text
                  style={{
                    textAlign: 'right',
                    color: Colors.grey,
                    fontWeight: 'bold',
                    lineHeight: sp(12) * 1.1,
                    fontSize: sp(12),
                  }}
                >
                  {`${AppConstants.brandName.toLowerCase()}\nrewards`}
                </Text>
              </View>
              <View style={{ height: h(40) }} />

              {/* The slot the ticket prints out of */}
              <View
                style={{
                  alignSelf: 'center',
                  height: h(15),
                  width: w(280),
                  backgroundColor: Colors.grey300,
                  borderRadius: r(10),
                  alignItems: 'center',
                  justifyContent: 'center',
                  shadowColor: Colors.black,
                  shadowOpacity: 0.26,
                  shadowRadius: 2.5,
                  shadowOffset: { width: 0, height: 5 },
                  elevation: 3,
                }}
              >
                <View style={{ height: h(4), width: w(270), backgroundColor: Colors.black87 }} />
              </View>
            </View>

            {/* 2. The animated ticket — stays blurred while it's still feeding
                out, then sharpens once fully printed. */}
            <View style={{ position: 'absolute', top: h(110), left: 0, right: 0, alignItems: 'center' }}>
              <Animated.View
                style={{
                  width: ticketWidth,
                  overflow: 'hidden',
                  height: printAnimation.interpolate({ inputRange: [0, 1], outputRange: [0, ticketHeight] }),
                }}
              >
                <ReferralTicketCard
                  width={ticketWidth}
                  height={ticketHeight}
                  rewardAmount={stats.rewardAmount}
                  blurRadius={blur}
                />
              </Animated.View>
            </View>

            {/* 3. Tap-to-create button (fades out once tapped) */}
            {!isPrintingStarted ? (
              <View style={{ position: 'absolute', top: h(200), left: 0, right: 0, alignItems: 'center' }}>
                <Pressable
                  onPressIn={() => setIsButtonPressed(true)}
                  onPressOut={() => setIsButtonPressed(false)}
                  onPress={() => {
                    setIsButtonPressed(false);
                    startPrinting(stats);
                  }}
                >
                  <Animated.View style={{ alignItems: 'center', transform: [{ scale: buttonScale }] }}>
                    <View
                      style={{
                        width: r(120),
                        height: r(120),
                        borderRadius: r(60),
                        backgroundColor: limitReached ? Colors.grey : theme.primaryColor,
                        borderWidth: w(10),
                        borderColor: Colors.white24,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Icon name="touch_app" color={Colors.white} size={sp(50)} />
                    </View>
                    <View style={{ height: h(20) }} />
                    <Text
                      style={{
                        color: limitReached ? Colors.grey : theme.primaryColor,
                        fontWeight: 'bold',
                        letterSpacing: 1.2,
                        fontSize: sp(13),
                      }}
                    >
                      {limitReached ? 'LIMIT REACHED' : 'TAP TO CREATE'}
                    </Text>
                  </Animated.View>
                </Pressable>
              </View>
            ) : null}
          </Animated.View>
        </View>

        {/* Invited Partners List */}
        {stats.invitedPartners.length > 0 ? (
          <View style={{ alignSelf: 'stretch' }}>
            <View style={{ height: h(40) }} />
            <View style={{ paddingHorizontal: w(20), flexDirection: 'row' }}>
              <Text style={{ color: Colors.white, fontSize: sp(18), fontWeight: 'bold' }}>Invited Partners</Text>
            </View>
            <View style={{ height: h(16) }} />
            {stats.invitedPartners.map((partner, index) => (
              <View
                key={partner.id || String(index)}
                style={{
                  marginHorizontal: w(20),
                  marginVertical: h(6),
                  padding: r(12),
                  backgroundColor: withAlpha(Colors.white, 0.05),
                  borderRadius: r(12),
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <View style={{ alignItems: 'flex-start' }}>
                  <Text style={{ color: Colors.white, fontSize: sp(16), fontWeight: 'bold' }}>
                    {partner.name.length > 0 ? partner.name : partner.phone}
                  </Text>
                  <View style={{ height: h(4) }} />
                  <Text style={{ color: Colors.grey, fontSize: sp(12) }}>
                    {`Joined: ${partner.invitedAt.split('T')[0]}`}
                  </Text>
                </View>
                {buildStatusChip(partner)}
              </View>
            ))}
          </View>
        ) : null}

        <View style={{ height: h(40) }} />
      </ScrollView>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: ReferEarnBackground.solid }}>
      {/* AppBar */}
      <View style={{ paddingTop: insets.top, height: insets.top + 56, flexDirection: 'row', alignItems: 'center' }}>
        <Pressable onPress={() => router.pop()} hitSlop={8} style={{ width: 56, alignItems: 'center' }}>
          <Icon name="arrow_back" color={Colors.white} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ color: Colors.white, fontSize: sp(16) }}>{'Refer & earn'}</Text>
        </View>
        <Pressable onPress={() => void router.push('/help')} hitSlop={8} style={{ width: 56, alignItems: 'center' }}>
          <Icon name="info_outline" color={Colors.white} />
        </Pressable>
      </View>
      <ReferEarnBackground>
        {statsState.when({
          data: (stats) => buildBody(stats),
          loading: () => (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator color={Colors.white} />
            </View>
          ),
          error: (e) => (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: Colors.red }}>{`Error: ${describeError(e)}`}</Text>
            </View>
          ),
        })}
      </ReferEarnBackground>
    </View>
  );
}
