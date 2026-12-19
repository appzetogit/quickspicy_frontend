import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Path } from 'react-native-svg';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppConstants } from '../../../../core/constants/app_constants';

export interface ReferralTicketCardProps {
  width: number;
  height: number;
  /**
   * Real per-referral reward from `GET /food/delivery/referrals/stats`.
   * Null hides the amount rather than printing a figure the rider won't get.
   */
  rewardAmount?: number | null;
  /**
   * RN: Flutter wrapped this card in `ImageFiltered(ImageFilter.blur)` while
   * printing; RN has no view blur, so the blur radius is applied to the art.
   */
  blurRadius?: number;
}

/**
 * The referral ticket visual — used both while it's printing out of the
 * machine and on the final result page.
 *
 * Renders assets/images/referral_ticket.webp; falls back to a hand-built ticket
 * layout if the artwork fails to load.
 */
export function ReferralTicketCard({ width, height, rewardAmount = null, blurRadius }: ReferralTicketCardProps) {
  const [failed, setFailed] = useState(false);

  return (
    <View style={{ width, height }}>
      {!failed ? (
        <Image
          source={require('../../../../../assets/images/referral_ticket.webp')}
          style={{ width, height }}
          contentFit="contain"
          blurRadius={blurRadius}
          onError={() => setFailed(true)}
        />
      ) : (
        <View style={{ width, height }}>
          {/* ClipPath(_TicketCardClipper) → the ticket outline filled with the ticket colour. */}
          <Svg style={StyleSheet.absoluteFill} width={width} height={height}>
            <Path d={ticketOutlinePath({ width, height }, r(14))} fill={ReferralTicketCard.ticketColor} />
          </Svg>
          <FallbackContent rewardAmount={rewardAmount} />
        </View>
      )}
    </View>
  );
}

/** Brand colour (the Flutter app used its own AppColors.primary here). */
ReferralTicketCard.ticketColor = '#E64100';

/**
 * assets/images/referral_ticket.webp is 417x520px. Callers should size this
 * widget to that same ratio (e.g. height = width / aspectRatio) so contain
 * never has to letterbox — otherwise the rendered art sits smaller than its
 * box, leaving a gap between the visible ticket edge and anything drawn to
 * trace that edge (like RotatingTicketBorder).
 */
ReferralTicketCard.aspectRatio = 417 / 520;

function FallbackContent({ rewardAmount }: { rewardAmount: number | null }) {
  return (
    <View style={{ flex: 1, paddingHorizontal: w(20), justifyContent: 'space-evenly', alignItems: 'center' }}>
      <View style={{ height: h(6) }} />
      <TicketLogo />
      <Mascot />
      <DashedDivider color={withAlpha(Colors.white, 0.35)} />
      <View style={{ alignItems: 'center' }}>
        <Text style={{ color: Colors.white70, fontSize: sp(12), letterSpacing: 2 }}>REFERRAL TICKET</Text>
        <View style={{ height: h(10) }} />
        <Text
          style={{
            textAlign: 'center',
            color: Colors.white,
            fontSize: sp(19),
            fontWeight: 'bold',
            lineHeight: sp(19) * 1.3,
          }}
        >
          Hey friend,{' '}
          {rewardAmount != null ? <Text style={{ color: '#FFD54F' }}>{`₹${rewardAmount}`}</Text> : null}
          {'\nreferral cash for you.'}
        </Text>
      </View>
      <View style={{ height: h(6) }} />
    </View>
  );
}

function TicketLogo() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View
        style={{
          width: r(34),
          height: r(34),
          borderRadius: r(17),
          backgroundColor: Colors.white,
          borderWidth: 1.5,
          borderColor: Colors.white70,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="location_on_rounded" color={ReferralTicketCard.ticketColor} size={sp(20)} />
      </View>
      <View style={{ width: w(10) }} />
      <View style={{ alignItems: 'flex-start' }}>
        <Text style={{ color: Colors.white, fontSize: sp(18), fontWeight: '800', lineHeight: sp(18) * 1.0 }}>
          {AppConstants.brandName}
        </Text>
        <Text
          style={{
            color: withAlpha(Colors.white, 0.85),
            fontSize: sp(13),
            fontWeight: '500',
            lineHeight: sp(13) * 1.1,
          }}
        >
          {AppConstants.brandSuffix}
        </Text>
      </View>
    </View>
  );
}

// Reserved for the delivery-partner mascot illustration
// (assets/images/referral_mascot.png).
// RN: a missing asset can't be required at bundle time, and the artwork isn't
// in the project, so the placeholder icon (Flutter's errorBuilder) is shown.
function Mascot() {
  return (
    <View style={{ height: h(140), justifyContent: 'center' }}>
      <Icon name="delivery_dining_rounded" size={sp(90)} color={Colors.white70} />
    </View>
  );
}

function DashedDivider({ color }: { color: string }) {
  const [maxWidth, setMaxWidth] = useState(0);
  const dashWidth = 6.0;
  const dashSpace = 4.0;
  const count = Math.floor(maxWidth / (dashWidth + dashSpace));
  return (
    <View
      style={{ alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'center' }}
      onLayout={(e) => setMaxWidth(e.nativeEvent.layout.width)}
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ paddingHorizontal: dashSpace / 2 }}>
          <View style={{ width: dashWidth, height: 1.5, backgroundColor: color }} />
        </View>
      ))}
    </View>
  );
}

/**
 * Traces the "ticket" outline: each corner has a small concave scalloped
 * notch bitten out of it, like a torn coupon stub. Shared by the fallback
 * clip above and by [RotatingTicketBorder] so the glow line follows the exact
 * same edge as the card itself. Returns an SVG path string.
 */
export function ticketOutlinePath(size: { width: number; height: number }, notch: number): string {
  const W = size.width;
  const H = size.height;
  const n = notch;
  // arcToPoint(clockwise: false) → SVG sweep-flag 0.
  return [
    `M ${n} 0`,
    `L ${W - n} 0`,
    `A ${n} ${n} 0 0 0 ${W} ${n}`,
    `L ${W} ${H - n}`,
    `A ${n} ${n} 0 0 0 ${W - n} ${H}`,
    `L ${n} ${H}`,
    `A ${n} ${n} 0 0 0 0 ${H - n}`,
    `L 0 ${n}`,
    `A ${n} ${n} 0 0 0 ${n} 0`,
    'Z',
  ].join(' ');
}
