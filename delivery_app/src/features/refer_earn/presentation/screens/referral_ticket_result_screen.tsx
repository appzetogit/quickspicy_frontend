import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { showSnackBar } from '../../../../ui/overlay';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Colors } from '../../../../presentation/branding/app_colors';
import { AppConstants } from '../../../../core/constants/app_constants';
import { referralControllerProvider } from '../../application/referral_controller';
import { ReferralTicketCard } from '../widgets/referral_ticket_card';
import { RotatingTicketBorder } from '../widgets/rotating_ticket_border';
import { FireParticleShareButton } from '../widgets/fire_particle_share_button';
import { ReferEarnBackground } from '../widgets/refer_earn_background';

/** Dart `'$e'` for the `Exception(err.message)` thrown by the controller. */
function describeError(e: unknown): string {
  return e instanceof Error ? `Exception: ${e.message}` : String(e);
}

/**
 * The dedicated "here's your ticket" page shown right after the referral
 * ticket finishes printing — just the ticket, the hand, and the share
 * button, without the printer machine chrome.
 */
export function ReferralTicketResultScreen() {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const statsState = useWatch(referralControllerProvider);

  const ticketWidth = w(240);
  const ticketHeight = ticketWidth / ReferralTicketCard.aspectRatio;

  const entryController = useRef(new Animated.Value(0)).current;
  const scaleAnimation = entryController.interpolate({
    inputRange: [0, 1],
    outputRange: [0.9, 1.0],
    easing: Easing.out(Easing.back(1.70158)),
  });
  const fadeAnimation = entryController.interpolate({
    inputRange: [0, 1],
    outputRange: [0.0, 1.0],
    easing: Easing.in(Easing.ease),
  });

  useEffect(() => {
    const anim = Animated.timing(entryController, {
      toValue: 1,
      duration: 450,
      easing: Easing.linear,
      // JS driver: the curves live in the interpolations, which the native driver ignores.
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [entryController]);

  const shareTicket = () => {
    const stats = ref.read(referralControllerProvider).value;
    if (stats == null) return;

    if (stats.referralLink.length > 0) {
      void Share.share({
        message: `Join ${AppConstants.brandName} as a delivery partner — we both earn! ${stats.referralLink}`,
      });
    } else if (stats.referralCode.length > 0) {
      void Share.share({
        message: `Join ${AppConstants.brandName} as a delivery partner. Use my referral code: ${stats.referralCode}`,
      });
    } else {
      showSnackBar({ message: 'Referral code not available right now.' });
    }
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
        <View style={{ width: 56 }} />
      </View>
      <ReferEarnBackground>
        <View style={{ flex: 1, paddingBottom: insets.bottom }}>
          {statsState.when({
            data: (stats) => {
              if (stats == null) return null;
              return (
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <View style={{ height: h(20) }} />
                  <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
                    <Icon name="people_alt_outlined" color={Colors.grey} size={20} />
                  </View>
                  <View style={{ height: h(8) }} />
                  <Text style={{ color: Colors.white, fontSize: sp(22), fontWeight: 'bold' }}>
                    {`Earn ₹${stats.rewardAmount} on every referral`}
                  </Text>
                  <View style={{ height: h(8) }} />
                  <View style={{ paddingHorizontal: w(20) }}>
                    <Text style={{ textAlign: 'center', color: Colors.grey400, fontSize: sp(14) }}>
                      {stats.rewardCondition}
                    </Text>
                  </View>

                  {/* Ticket — tilted, with a rotating glow tracing its edge. */}
                  <View style={{ flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
                    <Animated.View style={{ opacity: fadeAnimation, transform: [{ scale: scaleAnimation }] }}>
                      <View style={{ transform: [{ rotate: '-0.09rad' }] }}>
                        <RotatingTicketBorder width={ticketWidth} height={ticketHeight} notch={r(14)}>
                          <ReferralTicketCard width={ticketWidth} height={ticketHeight} rewardAmount={stats.rewardAmount} />
                        </RotatingTicketBorder>
                      </View>
                    </Animated.View>
                  </View>

                  {/* Share button */}
                  <View style={{ paddingBottom: h(24), alignItems: 'center' }}>
                    <FireParticleShareButton onPressed={shareTicket} />
                    {stats.referralCode.length > 0 ? (
                      <>
                        <View style={{ height: h(8) }} />
                        <Pressable
                          onPress={async () => {
                            await Clipboard.setStringAsync(stats.referralCode);
                            showSnackBar({ message: `Code ${stats.referralCode} copied` });
                          }}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderRadius: 20,
                          }}
                        >
                          <Icon name="copy" color={Colors.white} size={16} />
                          <View style={{ width: 8 }} />
                          <Text style={{ color: Colors.white }}>{`Copy code: ${stats.referralCode}`}</Text>
                        </Pressable>
                      </>
                    ) : null}
                    <View style={{ height: h(8) }} />
                    <Text style={{ textAlign: 'center', color: Colors.grey400, fontSize: sp(12) }}>
                      {`You earn ₹${stats.rewardAmount} & your friend gets\n₹${stats.rewardAmount} on successful referral`}
                    </Text>
                  </View>
                </View>
              );
            },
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
        </View>
      </ReferEarnBackground>
    </View>
  );
}
