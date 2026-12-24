import React from 'react';
import { Pressable, View } from 'react-native';
import { rewardDate, type OrderReward } from '../../../data/models/order_reward';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { copyCode } from './order_reward_popup';

const STATE: Record<OrderReward['state'], { label: string; color: string }> = {
  available: { label: 'AVAILABLE', color: '#16A34A' },
  redeemed: { label: 'REDEEMED', color: '#64748B' },
  expired: { label: 'EXPIRED', color: '#DC2626' },
  unavailable: { label: 'UNAVAILABLE', color: '#B45309' },
};

/** The customer's order rewards: usable ones first, then used and expired ones, marked as such. */
export function OrderRewardsSection({
  rewards,
  appliedCodes,
  onApply,
}: {
  rewards: OrderReward[];
  appliedCodes: string[];
  onApply: (code: string) => void;
}) {
  const isDark = useAppTheme().isDark;
  const palette = usePalette();
  const ink = isDark ? Colors.white : palette.fg('#0F172A');
  const muted = isDark ? palette.fg('#94A3B8') : palette.fg('#64748B');
  const sorted = [...rewards.filter((r) => r.state === 'available'), ...rewards.filter((r) => r.state !== 'available')];

  return (
    <View>
      <Text style={{ fontSize: 16, fontWeight: '900', color: ink }}>Your Order Rewards</Text>
      <View style={{ height: 12 }} />
      {sorted.map((reward) => {
        const usable = reward.state === 'available';
        const applied = appliedCodes.includes(reward.couponCode);
        const badge = STATE[reward.state];
        const validity =
          reward.state === 'unavailable' && reward.reason.length > 0
            ? reward.reason
            : reward.expiresAt != null
              ? `${reward.state === 'expired' ? 'Expired on' : 'Valid till'} ${rewardDate(reward.expiresAt)}`
              : '';
        return (
          <View
            key={reward.id}
            style={{
              marginBottom: 12,
              padding: 12,
              flexDirection: 'row',
              borderRadius: 16,
              borderWidth: 1,
              borderColor: usable ? withAlpha(AppColors.primary, 0.4) : isDark ? '#334155' : '#E2E8F0',
              backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg(Colors.white),
              opacity: usable ? 1 : 0.65,
            }}
          >
            {reward.image.length > 0 ? (
              <SmartImage url={reward.image} category={ImageCategory.food} width={58} height={58} style={{ borderRadius: 12 }} />
            ) : (
              <View
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: withAlpha(AppColors.primary, 0.12),
                }}
              >
                <Icon name="card_giftcard_rounded" size={28} color={AppColors.primary} />
              </View>
            )}
            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                <Text numberOfLines={2} style={{ flex: 1, fontSize: 13, fontWeight: '700', color: ink }}>
                  {reward.title}
                </Text>
                <View style={{ marginLeft: 8, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: withAlpha(badge.color, 0.14) }}>
                  <Text style={{ fontSize: 8.5, fontWeight: '900', color: badge.color }}>{badge.label}</Text>
                </View>
              </View>
              <Text style={{ marginTop: 2, fontSize: 15, fontWeight: '900', color: AppColors.primary }}>{reward.headline}</Text>
              {reward.conditions.length > 0 && (
                <Text numberOfLines={2} style={{ marginTop: 2, fontSize: 10.5, color: muted }}>
                  {reward.conditions.join(' · ')}
                </Text>
              )}
              {validity.length > 0 && <Text style={{ marginTop: 2, fontSize: 10.5, fontWeight: '600', color: muted }}>{validity}</Text>}
              <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <View
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderStyle: 'dashed',
                    borderColor: withAlpha(AppColors.primary, 0.5),
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '900', color: ink }}>{reward.couponCode}</Text>
                </View>
                {usable && (
                  <>
                    <Pressable
                      onPress={() => copyCode(reward.couponCode)}
                      style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: AppColors.primary }}
                    >
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: AppColors.primary }}>Copy Code</Text>
                    </Pressable>
                    <Pressable
                      disabled={applied}
                      onPress={() => onApply(reward.couponCode)}
                      style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: AppColors.primary, opacity: applied ? 0.6 : 1 }}
                    >
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: Colors.white }}>{applied ? 'Applied' : 'Apply'}</Text>
                    </Pressable>
                  </>
                )}
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}
