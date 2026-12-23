import React from 'react';
import { View } from 'react-native';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { showModalBottomSheet } from '../../../ui/overlay';
import { FutureProvider } from '../../../core/state/riverpod';
import { catalogRemoteDataSourceProvider } from '../../../di/catalog_providers';
import { Colors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';

import { AppColors } from '../../branding/app_colors';
/**
 * Live offers from `GET /food/restaurant/offers`.
 *
 * The backend prebuilds `headline` and `conditions`, so the UI renders what it
 * is given. There is deliberately no fallback list.
 *
 * `autoDispose` is load-bearing: a coupon can be live only between 12:00 and
 * 15:00, so a list held for the whole session would keep offering a lunch
 * code at dinner. Disposing with the last listener means every screen that
 * opens re-reads what is valid this minute.
 */
export const offersProvider = FutureProvider.autoDispose<Record<string, any>[]>(async (ref) => {
  return ref.watch(catalogRemoteDataSourceProvider).getOffers();
});

/**
 * Offers usable at one restaurant. Scoping server-side also drops coupons the
 * user has already exhausted and first-order-only ones they no longer qualify
 * for. `autoDispose` for the same time-sensitivity reason as [offersProvider].
 */
export const restaurantOffersProvider = FutureProvider.autoDispose.family<Record<string, any>[], string>(
  (ref, restaurantId) => {
    return ref.watch(catalogRemoteDataSourceProvider).getOffers({ restaurantId });
  },
);

/**
 * The server's own wording for an offer, e.g. "50% OFF up to ₹60". Never
 * rebuilt from `discountValue`/`maxDiscount` on the phone. Falls back to the
 * legacy `title` only for offers an older backend returned without a headline.
 */
export function offerHeadline(offer: Record<string, any>): string {
  const headline = String(offer['headline'] ?? '');
  return headline.length > 0 ? headline : String(offer['title'] ?? '');
}

function conditionList(offer: Record<string, any>): string[] {
  const list = Array.isArray(offer['conditions']) ? (offer['conditions'] as any[]) : [];
  return list.map((e) => String(e).trim()).filter((s) => s.length > 0);
}

/**
 * The offer's qualifying rules, already phrased by the server —
 * "on orders above ₹199 · Mon-Fri · 12:00-15:00 · once per customer".
 */
export function offerConditions(offer: Record<string, any>): string {
  return conditionList(offer).join(' · ');
}

/**
 * Bottom sheet spelling out an offer's rules. Every line is the server's own
 * wording, so the terms shown here are the terms enforced at checkout.
 */
export function showOfferDetailsSheet(offer: Record<string, any>): Promise<void> {
  const headline = offerHeadline(offer);
  const code = String(offer['couponCode'] ?? offer['code'] ?? '');
  const conditions = conditionList(offer);

  return showModalBottomSheet<void>({
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: 'transparent',
    borderRadius: 0,
    builder: () => <OfferDetailsSheet headline={headline} code={code} conditions={conditions} />,
  }).then(() => undefined);
}

function OfferDetailsSheet({ headline, code, conditions }: { headline: string; code: string; conditions: string[] }) {
  const isDark = useAppTheme().isDark;
  const palette = usePalette();
  return (
    <View
      style={{
        paddingLeft: 20,
        paddingTop: 20,
        paddingRight: 20,
        paddingBottom: 28,
        backgroundColor: isDark ? palette.bg('#0F172A') : palette.bg(Colors.white),
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
      }}
    >
      <View style={{ alignItems: 'center' }}>
        <View
          style={{
            marginBottom: 16,
            width: 38,
            height: 4,
            backgroundColor: isDark ? palette.bg('#334155') : palette.bg('#CBD5E1'),
            borderRadius: 2,
          }}
        />
      </View>
      <Text style={{ fontSize: 18, fontWeight: '900', color: isDark ? Colors.white : palette.fg('#0F172A') }}>
        {headline.length > 0 ? headline : code}
      </Text>
      {code.length > 0 && (
        <>
          <View style={{ height: 2 }} />
          <Text style={{ fontSize: 12.5, fontWeight: '700', color: palette.fg(AppColors.primary), letterSpacing: 0.5 }}>{code}</Text>
        </>
      )}
      <View style={{ height: 18 }} />
      {conditions.length === 0 ? (
        <Text
          style={{
            fontSize: 12.5,
            fontWeight: '500',
            color: isDark ? palette.fg('#94A3B8') : palette.fg('#64748B'),
          }}
        >
          No extra conditions on this offer.
        </Text>
      ) : (
        conditions.map((c, i) => <DetailRow key={i} isDark={isDark} icon="check_circle_outline_rounded" text={c} />)
      )}
    </View>
  );
}

function DetailRow({ isDark, icon, text }: { isDark: boolean; icon: string; text: string }) {
  return (
    <View style={{ paddingBottom: 10, flexDirection: 'row', alignItems: 'flex-start' }}>
      <Icon name={icon} size={16} color={AppColors.primary} />
      <View style={{ width: 8 }} />
      <Text style={{ flex: 1, fontSize: 12.5, fontWeight: '600', color: isDark ? Colors.white : '#0F172A' }}>{text}</Text>
    </View>
  );
}
