import * as Clipboard from 'expo-clipboard';
import { Image as ExpoImage } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { invalidate, read, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { rewardDate, type OrderReward } from '../../../data/models/order_reward';
import { accountRemoteDataSourceProvider } from '../../../di/account_providers';
import { pushServiceProvider } from '../../../di/push_providers';
import { Icon } from '../../../ui/Icon';
import { showDialog } from '../../../ui/overlay';
import { router, useCurrentPath } from '../../../ui/router';
import { Text } from '../../../ui/Text';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { AppColors, Colors, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { RouteNames } from '../../navigation/route_names';
import { orderRewardsProvider } from '../viewmodels/order_rewards_viewmodel';

/** Screens it may open over: never sign-in, the cart, checkout, chat or a live order. */
const POPUP_PATHS = new Set<string>([RouteNames.home, RouteNames.orders, RouteNames.profile, RouteNames.allOffers]);

/** Asking again on every tab change would be a request per tap. */
const ASK_EVERY_MS = 30_000;

/**
 * "Your Next Order Reward!", once per unlocked offer. Checked when the app
 * opens or comes back, after sign-in, and as soon as the unlock push lands.
 * Renders nothing itself.
 */
export function OrderRewardWatcher() {
  const path = useCurrentPath();
  const userId = useWatch(authViewModelProvider).value?.id ?? null;
  const [nudge, setNudge] = useState(0);
  const askedAt = useRef(0);
  const askedFor = useRef('');
  const open = useRef(false);

  useEffect(() => {
    const bump = () => setNudge((n) => n + 1);
    const app = AppState.addEventListener('change', (s) => s === 'active' && bump());
    const push = read(pushServiceProvider).onForeground.listen((message) => {
      if (message.data?.['type'] !== 'order_offer_unlocked') return;
      askedAt.current = 0;
      invalidate(orderRewardsProvider);
      bump();
    });
    return () => {
      app.remove();
      push.cancel();
    };
  }, []);

  useEffect(() => {
    if (userId == null || open.current || !POPUP_PATHS.has(path)) return;
    if (askedFor.current === userId && Date.now() - askedAt.current < ASK_EVERY_MS) return;
    askedAt.current = Date.now();
    askedFor.current = userId;
    void (async () => {
      const account = read(accountRemoteDataSourceProvider);
      // Offline: asked again next time.
      const reward = await account.getOrderRewards().then((r) => r.popup, () => null);
      if (reward == null || open.current) return;
      // The customer moved on, or signed out, while it loaded.
      if (!POPUP_PATHS.has(router.currentPath) || read(authViewModelProvider).value?.id !== userId) {
        askedAt.current = 0;
        return;
      }
      open.current = true;
      const seeOffers = await showDialog<boolean>({
        useDefaultContainer: false,
        builder: (close) => <RewardCard reward={reward} close={close} />,
      });
      open.current = false;
      void account.markOrderRewardSeen(reward.id).catch(() => {});
      if (seeOffers === true) router.go(RouteNames.allOffers);
    })();
  }, [path, userId, nudge]);

  return null;
}

function RewardCard({ reward, close }: { reward: OrderReward; close: (result?: any) => void }) {
  const isDark = useAppTheme().isDark;
  const { width, height } = useWindowDimensions();
  const [imageFailed, setImageFailed] = useState(false);
  const ink = isDark ? Colors.white : '#0F172A';
  const muted = isDark ? '#94A3B8' : '#64748B';
  const cardWidth = Math.min(width - 40, 360);

  return (
    <View
      style={{
        width: cardWidth,
        maxHeight: height * 0.85,
        borderRadius: 22,
        overflow: 'hidden',
        backgroundColor: isDark ? '#1E293B' : Colors.white,
      }}
    >
      <ScrollView bounces={false} contentContainerStyle={{ alignItems: 'center' }}>
        {reward.image.length > 0 && !imageFailed ? (
          <ExpoImage
            source={{ uri: reward.image }}
            contentFit="cover"
            onError={() => setImageFailed(true)}
            style={{ width: cardWidth, height: cardWidth * 0.55 }}
          />
        ) : (
          <View style={{ width: cardWidth, height: 116, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.primary }}>
            <Icon name="card_giftcard_rounded" size={52} color={Colors.white} />
          </View>
        )}
        <View style={{ padding: 20, alignItems: 'center', alignSelf: 'stretch' }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: ink, textAlign: 'center' }}>{reward.title}</Text>
          <Text style={{ marginTop: 6, fontSize: 23, fontWeight: '900', color: AppColors.primary, textAlign: 'center' }}>
            {`Unlocked ${reward.headline}`}
          </Text>
          {reward.message.length > 0 && (
            <Text style={{ marginTop: 8, fontSize: 13, lineHeight: 19, color: muted, textAlign: 'center' }}>{reward.message}</Text>
          )}
          <Text style={{ marginTop: 16, fontSize: 10.5, fontWeight: '800', letterSpacing: 1, color: muted }}>PROMO CODE</Text>
          <Pressable
            accessibilityLabel={`Copy code ${reward.couponCode}`}
            onPress={() => copyCode(reward.couponCode)}
            style={{
              marginTop: 6,
              flexDirection: 'row',
              alignItems: 'center',
              columnGap: 10,
              paddingHorizontal: 18,
              paddingVertical: 10,
              borderRadius: 12,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: AppColors.primary,
              backgroundColor: withAlpha(AppColors.primary, 0.08),
            }}
          >
            <Text style={{ fontSize: 17, fontWeight: '900', letterSpacing: 1, color: ink }}>{reward.couponCode}</Text>
            <Text style={{ fontSize: 11, fontWeight: '900', color: AppColors.primary }}>COPY</Text>
          </Pressable>
          <Text style={{ marginTop: 10, fontSize: 12, color: muted, textAlign: 'center' }}>
            {reward.expiresAt != null
              ? `Use this code before its expiry date, ${rewardDate(reward.expiresAt)}`
              : 'Use this code on your next order'}
          </Text>
          <Pressable
            onPress={() => close(true)}
            style={{
              marginTop: 18,
              alignSelf: 'stretch',
              height: 46,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: AppColors.primary,
            }}
          >
            <Text style={{ fontSize: 14.5, fontWeight: '800', color: Colors.white }}>View my offers</Text>
          </Pressable>
        </View>
      </ScrollView>
      <Pressable
        accessibilityLabel="Close"
        hitSlop={8}
        onPress={() => close(false)}
        style={{
          position: 'absolute',
          top: 10,
          right: 10,
          width: 32,
          height: 32,
          borderRadius: 16,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(255,255,255,0.92)',
        }}
      >
        <Icon name="close_rounded" size={18} color="#0F172A" />
      </Pressable>
    </View>
  );
}

export function copyCode(code: string): void {
  Haptics.light();
  void Clipboard.setStringAsync(code).then(
    () => AppSnackbar.success(`Code ${code} copied!`),
    () => AppSnackbar.error('Could not copy the code'),
  );
}
