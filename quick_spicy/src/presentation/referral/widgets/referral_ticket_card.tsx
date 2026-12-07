import React, { useRef } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Path, Stop } from 'react-native-svg';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { h, r, sp, w } from '../../../ui/screen_util';
import { useWatch } from '../../../core/state/riverpod';
import { ReferralDetails } from '../../../data/models/wallet_model';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { referralDetailsProvider } from '../viewmodels/referral_viewmodel';
import { TicketCardClipper } from './ticket_clipper';

export interface ReferralTicketCardProps {
  width?: number | null;
  height?: number | null;
}

export function ReferralTicketCard({ width, height }: ReferralTicketCardProps) {
  const palette = usePalette();
  const details: ReferralDetails = useWatch(referralDetailsProvider).value ?? new ReferralDetails({});
  const user = useWatch(authViewModelProvider).value;
  const gradId = useRef(`ticketGrad${Math.random().toString(36).slice(2)}`).current;

  // No placeholder code: a made-up code would be rejected by the backend.
  const code: string = details.referralCode.length > 0 ? details.referralCode : (user?.referralCode ?? '');
  // Empty when the backend hasn't set a referral reward, so the ticket omits
  // the figure instead of promising an amount that is never credited.
  const rewardStr = details.rewardAmount > 0 ? `₹${details.rewardAmount.toFixed(0)}` : '';

  const cardWidth = width ?? w(260);
  const cardHeight = height ?? cardWidth / ReferralTicketCard.aspectRatio;
  const notch = r(14);
  const clipPath = new TicketCardClipper({ notch }).getClip({ width: cardWidth, height: cardHeight });

  return (
    <View
      style={{
        width: cardWidth,
        height: cardHeight,
        // RN: iOS shadows follow the drawn ticket; Android has no shadow for a path shape.
        shadowColor: '#000',
        shadowOpacity: 0.38,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 8 },
      }}
    >
      {/* ClipPath(TicketCardClipper) over the diagonal brand gradient */}
      <Svg width={cardWidth} height={cardHeight} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Defs>
          <SvgLinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={AppColors.primary} />
            <Stop offset="1" stopColor={AppColors.primaryLight} />
          </SvgLinearGradient>
        </Defs>
        <Path d={clipPath} fill={`url(#${gradId})`} />
      </Svg>

      <View
        style={{
          flex: 1,
          paddingHorizontal: w(16),
          paddingVertical: h(16),
          justifyContent: 'space-between',
        }}
      >
        {/* 1. Top Logo Section */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ padding: r(6), backgroundColor: Colors.white24, borderRadius: 999 }}>
              <Icon name="fastfood_rounded" color={Colors.white} size={sp(18)} />
            </View>
            <View style={{ width: w(8) }} />
            <Text style={{ color: Colors.white, fontSize: sp(13), fontWeight: '900', letterSpacing: 1.2 }}>QUICK SPICY</Text>
          </View>
          <View
            style={{ paddingHorizontal: w(8), paddingVertical: h(3), backgroundColor: palette.bg(Colors.white), borderRadius: r(10) }}
          >
            <Text style={{ color: AppColors.primary, fontSize: sp(10), fontWeight: '700' }}>TICKET</Text>
          </View>
        </View>

        {/* 2. Dashed Divider Line */}
        <View style={{ flexDirection: 'row' }}>
          {Array.from({ length: 24 }, (_, index) => (
            <View
              key={index}
              style={{ flex: 1, height: h(1.5), backgroundColor: index % 2 === 0 ? 'rgba(255,255,255,0.6)' : 'transparent' }}
            />
          ))}
        </View>

        {/* 3. Center Reward Amount */}
        <View style={{ alignItems: 'center' }}>
          <Text style={{ color: Colors.white70, fontSize: sp(10), fontWeight: '700', letterSpacing: 1.2 }}>
            YOU GET
          </Text>
          <View style={{ height: h(2) }} />
          <Text style={{ color: Colors.white, fontSize: sp(34), fontWeight: '900' }}>{rewardStr}</Text>
          <View style={{ height: h(2) }} />
          <Text style={{ color: withAlpha(Colors.white, 0.9), fontSize: sp(11) }}>When your friend signs up</Text>
        </View>

        {/* 4. Bottom Referral Code Box */}
        <View
          style={{
            width: '100%',
            paddingVertical: h(8),
            paddingHorizontal: w(10),
            backgroundColor: palette.bg(Colors.white),
            borderRadius: r(12),
            alignItems: 'center',
          }}
        >
          <Text style={{ color: Colors.grey600, fontSize: sp(9), fontWeight: '700' }}>REFERRAL CODE</Text>
          <View style={{ height: h(2) }} />
          <Text style={{ color: AppColors.primary, fontSize: sp(16), fontWeight: '900', letterSpacing: 1.5 }}>{code}</Text>
        </View>
      </View>
    </View>
  );
}

ReferralTicketCard.aspectRatio = 417 / 520;
