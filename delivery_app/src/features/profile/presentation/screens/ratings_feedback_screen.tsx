import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { w, h, sp, r } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { useWatch } from '../../../../core/state/riverpod';
import { AppColors, AppPalette, useAppPalette } from '../../../../core/theme/app_colors';
import { authControllerProvider } from '../../../auth/application/auth_controller';
import { AuthAuthenticated } from '../../../auth/application/auth_state';

type Json = Record<string, any>;

const isMap = (v: unknown): v is Json => v != null && typeof v === 'object' && !Array.isArray(v);

/**
 * Every rating and comment customers have left for this rider.
 *
 * The menu item used to flash the average in a snackbar and nothing else, so a
 * rider never saw what customers actually said. The backend does not serve
 * individual reviews yet, so this shows the profile's rating summary.
 */
export function RatingsFeedbackScreen() {
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const c = theme.isDark ? AppPalette.dark() : AppPalette.light();
  const auth = useWatch(authControllerProvider);
  const user = auth instanceof AuthAuthenticated ? auth.user : null;

  // FutureBuilder: `done` false while the current future is in flight.
  const [snap, setSnap] = useState<{ done: boolean; data: Json | null; hasData: boolean }>({
    done: false,
    data: null,
    hasData: false,
  });
  const [refreshing, setRefreshing] = useState(false);
  const mountedRef = useRef(true);

  // The backend has no per-review endpoint for riders (GET /food/delivery/reviews
  // answers 404), so only the average and count from the rider's profile are shown.
  // ponytail: restore the request once the backend serves the rider's reviews.
  const load = useCallback(async (): Promise<Json | null> => null, []);

  const run = useCallback(async () => {
    setSnap((s) => ({ ...s, done: false }));
    const data = await load();
    if (mountedRef.current) setSnap({ done: true, data, hasData: data != null });
  }, [load]);

  useEffect(() => {
    mountedRef.current = true;
    void run();
    return () => {
      mountedRef.current = false;
    };
  }, [run]);

  const refresh = async () => {
    setRefreshing(true);
    await run();
    if (mountedRef.current) setRefreshing(false);
  };

  // Spinner only while there is nothing to show yet: on pull-to-refresh the
  // last data stays on screen instead of jumping to a loader.
  let body: React.ReactNode;
  if (!snap.done && !snap.hasData) {
    body = (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={AppColors.primary} size="large" />
      </View>
    );
  } else {
    const data = snap.data;
    const avgRaw = data?.['averageRating'];
    const average = typeof avgRaw === 'number' ? avgRaw : user?.rating ?? 0;
    const countRaw = data?.['totalRatings'];
    const count = typeof countRaw === 'number' ? Math.trunc(countRaw) : user?.totalRatings ?? 0;
    const reviews: Json[] = (Array.isArray(data?.['reviews']) ? (data!['reviews'] as unknown[]) : []).filter(isMap);

    body = (
      <ScrollView
        contentContainerStyle={{ padding: w(16), paddingBottom: w(16) + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            colors={[AppColors.primary]}
            tintColor={AppColors.primary}
          />
        }
      >
        <SummaryCard average={average} count={count} />
        <View style={{ height: h(16) }} />
        {data == null ? (
          <Message
            icon="cloud_off_rounded"
            text={'Individual customer comments are not available yet.'}
          />
        ) : reviews.length === 0 ? (
          <Message
            icon="reviews_outlined"
            text={'No customer feedback yet. Ratings appear here once customers rate your deliveries.'}
          />
        ) : (
          reviews.map((rv, i) => (
            <React.Fragment key={i}>
              <ReviewCard review={rv} />
              <View style={{ height: h(10) }} />
            </React.Fragment>
          ))
        )}
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {/* AppBar (appBarTheme: background, textPrimary, w800 18) */}
      <View style={{ paddingTop: insets.top, backgroundColor: c.background }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 }}>
          <Pressable
            onPress={() => router.pop()}
            hitSlop={8}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back" size={24} color={c.textPrimary} />
          </Pressable>
          <Text style={{ marginLeft: 12, color: c.textPrimary, fontSize: 18, fontWeight: '800' }}>
            Ratings & Feedback
          </Text>
        </View>
      </View>
      {body}
    </View>
  );
}

function SummaryCard({ average, count }: { average: number; count: number }) {
  return (
    <View
      style={{
        padding: w(20),
        backgroundColor: AppColors.primaryDark,
        borderRadius: r(20),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Text style={{ color: Colors.white, fontSize: sp(40), fontWeight: '900' }}>
        {count > 0 ? average.toFixed(1) : '—'}
      </Text>
      <View style={{ width: w(16) }} />
      <View style={{ flex: 1, alignItems: 'flex-start' }}>
        <Stars rating={count > 0 ? average : 0} size={sp(20)} />
        <View style={{ height: h(6) }} />
        <Text style={{ color: withAlpha(Colors.white, 0.85), fontSize: sp(13), fontWeight: '600' }}>
          {count === 1 ? 'From 1 rating' : `From ${count} ratings`}
        </Text>
      </View>
    </View>
  );
}

function ReviewCard({ review }: { review: Json }) {
  const c = useAppPalette();
  const ratingRaw = review['rating'];
  const rating = typeof ratingRaw === 'number' ? ratingRaw : 0;
  const comment = String(review['comment'] ?? '').trim();
  const name = String(review['customerName'] ?? 'Customer');
  const orderId = String(review['orderId'] ?? '');
  const ratedAtRaw = String(review['ratedAt'] ?? '');
  const parsed = ratedAtRaw.length > 0 ? new Date(ratedAtRaw) : null;
  const at = parsed != null && !Number.isNaN(parsed.getTime()) ? parsed : null;

  return (
    <View
      style={{
        padding: w(14),
        backgroundColor: c.surface,
        borderRadius: r(16),
        borderWidth: 1,
        borderColor: c.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Stars rating={rating} size={sp(16)} />
        <View style={{ flex: 1 }} />
        {at != null && <Text style={{ fontSize: sp(11), color: c.textSecondary }}>{formatDate(at)}</Text>}
      </View>
      {comment.length > 0 && (
        <>
          <View style={{ height: h(8) }} />
          <Text style={{ fontSize: sp(13.5), lineHeight: sp(13.5) * 1.4 }}>{comment}</Text>
        </>
      )}
      <View style={{ height: h(8) }} />
      <Text style={{ fontSize: sp(11.5), color: c.textSecondary, fontWeight: '600' }}>
        {orderId.length === 0 ? name : `${name} · Order #${orderId}`}
      </Text>
    </View>
  );
}

/** "7 Sep 2026". Written out rather than pulling in a date library for one label. */
function formatDate(at: Date): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${at.getDate()} ${months[at.getMonth()]} ${at.getFullYear()}`;
}

function Stars({ rating, size }: { rating: number; size: number }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon
          key={i}
          name={rating >= i ? 'star_rounded' : rating >= i - 0.5 ? 'star_half_rounded' : 'star_outline_rounded'}
          color="#FFB01D"
          size={size}
        />
      ))}
    </View>
  );
}

function Message({ icon, text }: { icon: string; text: string }) {
  return (
    <View style={{ paddingVertical: h(40), paddingHorizontal: w(16), alignItems: 'center' }}>
      <Icon name={icon} size={sp(44)} color={Colors.grey400} />
      <View style={{ height: h(12) }} />
      <Text style={{ textAlign: 'center', fontSize: sp(13), color: useAppPalette().textSecondary }}>{text}</Text>
    </View>
  );
}
