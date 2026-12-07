import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { FutureProvider, useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { AppRefreshIndicator } from '../../../../core/widgets/app_refresh_indicator';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme, type AppThemeData } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { Text } from '../../../../ui/Text';
import type { ComplaintModel } from '../../../complaints/domain/complaint_model';
import { complaintControllerProvider } from '../../../complaints/presentation/controllers/complaint_controller';
import { orderRepositoryProvider } from '../../../orders/data/order_repository';
import type { OrderModel } from '../../../orders/domain/order_model';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';

/**
 * Customer reviews: the ratings customers left on this restaurant's orders.
 * ponytail: scans the latest 100 orders; needs a server reviews endpoint
 * with paging once a restaurant has more rated orders than that.
 */
const reviewsProvider = FutureProvider.autoDispose<OrderModel[]>(async (ref) => {
  const page = await ref.read(orderRepositoryProvider).list({ limit: 100 });
  return page.orders.filter((o: OrderModel) => o.customerRating != null);
});

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** intl `DateFormat('d MMM, h:mm a')` on local time. */
function formatDayTime(d: Date): string {
  const h12 = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${h12}:${mm} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

const GREY_600 = '#757575';
const GREY_300 = '#E0E0E0';

export interface ComplaintsScreenProps {
  initialTab?: string;
}

export function ComplaintsScreen({ initialTab = 'complaints' }: ComplaintsScreenProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [isComplaintsTab, setIsComplaintsTab] = useState(initialTab !== 'reviews');
  const restaurantName = useWatch(restaurantProfileControllerProvider).value?.restaurantName ?? '—';

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      <View style={{ paddingTop: insets.top, backgroundColor: theme.scaffoldBackgroundColor }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={() => {
              if (router.canPop()) router.pop();
            }}
            style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back" color={theme.colorScheme.onSurface} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text
              style={{
                color: AppColors.textSecondaryLight,
                fontSize: 10,
                fontWeight: '700',
                letterSpacing: 1.2,
              }}
            >
              SHOWING DATA FOR
            </Text>
            <Text numberOfLines={1} style={{ color: theme.colorScheme.onSurface, fontWeight: '700', fontSize: 18 }}>
              {restaurantName}
            </Text>
          </View>
        </View>
      </View>
      <View style={{ flex: 1, padding: 16, paddingBottom: 16 + insets.bottom }}>
        <View style={{ flexDirection: 'row' }}>
          <TabButton theme={theme} label="Complaints" selected={isComplaintsTab} onTap={() => setIsComplaintsTab(true)} />
          <View style={{ width: 12 }} />
          <TabButton theme={theme} label="Reviews" selected={!isComplaintsTab} onTap={() => setIsComplaintsTab(false)} />
        </View>
        <View style={{ height: 24 }} />
        <View style={{ flex: 1 }}>{isComplaintsTab ? <ComplaintsList theme={theme} /> : <ReviewsList theme={theme} />}</View>
      </View>
    </View>
  );
}

function TabButton({
  theme,
  label,
  selected,
  onTap,
}: {
  theme: AppThemeData;
  label: string;
  selected: boolean;
  onTap: () => void;
}) {
  return (
    <Pressable
      onPress={onTap}
      style={{
        flex: 1,
        paddingVertical: 12,
        backgroundColor: selected ? withAlpha(AppColors.primary, 0.1) : theme.cardColor,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: selected ? AppColors.primary : withAlpha(theme.dividerColor, 0.3),
        alignItems: 'center',
      }}
    >
      <Text
        style={{
          color: selected ? AppColors.primary : theme.colorScheme.onSurface,
          fontWeight: '700',
          fontSize: 14,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={AppColors.primary} />
    </View>
  );
}

/** Scrollable so pull-to-refresh works; AppRefreshIndicator injects `refreshControl`. */
function ErrorList({ message, refreshControl }: { message: string; refreshControl?: React.ReactElement<any> }) {
  return (
    <ScrollView refreshControl={refreshControl}>
      <View style={{ padding: 24 }}>
        <Text style={{ textAlign: 'center' }}>{message}</Text>
      </View>
    </ScrollView>
  );
}

function ComplaintsList({ theme }: { theme: AppThemeData }) {
  const ref = useProviderRef();
  const complaintsAsync = useWatch(complaintControllerProvider);

  return (
    <AppRefreshIndicator
      onRefresh={() => ref.read(complaintControllerProvider.notifier).refresh()}
      child={complaintsAsync.when({
        loading: () => <Loading />,
        error: (error: unknown) => (
          <ErrorList message={error instanceof ApiException ? error.message : 'Failed to load complaints.'} />
        ),
        data: (complaints: ComplaintModel[]) =>
          complaints.length === 0 ? (
            <EmptyState theme={theme} title="No complaints found" fill />
          ) : (
            <FlatList
              data={complaints}
              keyExtractor={(_, i) => `${i}`}
              ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
              renderItem={({ item }) => <ComplaintCard theme={theme} complaint={item} />}
            />
          ),
      })}
    />
  );
}

function ComplaintCard({ theme, complaint }: { theme: AppThemeData; complaint: ComplaintModel }) {
  const onSurface = theme.colorScheme.onSurface;
  const statusColor =
    complaint.status === 'resolved' ? Colors.green : complaint.status === 'in-progress' ? Colors.blue : AppColors.warning;

  return (
    <View
      style={{
        padding: 16,
        backgroundColor: theme.cardColor,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.3),
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontWeight: '700', fontSize: 15, color: onSurface }}>
          {complaint.issueType.length === 0 ? 'Complaint' : complaint.issueType}
        </Text>
        <View
          style={{
            paddingHorizontal: 10,
            paddingVertical: 4,
            backgroundColor: withAlpha(statusColor, 0.1),
            borderRadius: 12,
          }}
        >
          <Text style={{ color: statusColor, fontSize: 11, fontWeight: '700' }}>{complaint.status}</Text>
        </View>
      </View>
      {complaint.description.length > 0 ? (
        <>
          <View style={{ height: 8 }} />
          <Text style={{ fontSize: 13, color: withAlpha(onSurface, 0.8) }}>{complaint.description}</Text>
        </>
      ) : null}
      <View style={{ height: 12 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {complaint.orderDisplayId.length > 0 ? (
          <>
            <Icon name="receipt_long_outlined" size={14} color={withAlpha(onSurface, 0.5)} />
            <View style={{ width: 4 }} />
            <Text style={{ fontSize: 12, color: withAlpha(onSurface, 0.6) }}>{complaint.orderDisplayId}</Text>
            <View style={{ width: 12 }} />
          </>
        ) : null}
        <Icon name="person_outline" size={14} color={withAlpha(onSurface, 0.5)} />
        <View style={{ width: 4 }} />
        <Text style={{ fontSize: 12, color: withAlpha(onSurface, 0.6) }}>{complaint.customerName}</Text>
        <View style={{ flex: 1 }} />
        <Text style={{ fontSize: 11, color: withAlpha(onSurface, 0.5) }}>{formatDayTime(complaint.createdAt)}</Text>
      </View>
      {complaint.adminResponse.length > 0 ? (
        <>
          <View style={{ height: 12 }} />
          <View style={{ padding: 10, backgroundColor: withAlpha(AppColors.primary, 0.06), borderRadius: 10 }}>
            <Text style={{ fontSize: 12 }}>{`Support: ${complaint.adminResponse}`}</Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

function ReviewsList({ theme }: { theme: AppThemeData }) {
  const ref = useProviderRef();
  const reviewsAsync = useWatch(reviewsProvider);

  return (
    <AppRefreshIndicator
      onRefresh={async () => {
        ref.invalidate(reviewsProvider);
        await ref.read(reviewsProvider.future);
      }}
      child={reviewsAsync.when({
        loading: () => <Loading />,
        error: (error: unknown) => (
          <ErrorList message={error instanceof ApiException ? error.message : 'Failed to load reviews.'} />
        ),
        data: (reviews: OrderModel[]) => {
          if (reviews.length === 0) {
            return (
              <ScrollView>
                <EmptyState
                  theme={theme}
                  title="No reviews yet"
                  subtitle="Ratings customers give your orders show up here."
                  icon="star_outline"
                />
              </ScrollView>
            );
          }
          const avg = reviews.reduce((s, o) => s + (o.customerRating as number), 0) / reviews.length;
          return (
            <FlatList
              data={[null, ...reviews]}
              keyExtractor={(_, i) => `${i}`}
              ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
              renderItem={({ item }) => {
                if (item == null) {
                  return (
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Icon name="star" color={AppColors.rating} size={28} />
                      <View style={{ width: 6 }} />
                      <Text style={{ fontSize: 24, fontWeight: '700' }}>{avg.toFixed(1)}</Text>
                      <View style={{ width: 8 }} />
                      <Text style={{ color: GREY_600 }}>
                        {`${reviews.length} rating${reviews.length === 1 ? '' : 's'}`}
                      </Text>
                    </View>
                  );
                }
                return <ReviewCard order={item} />;
              }}
            />
          );
        },
      })}
    />
  );
}

function ReviewCard({ order }: { order: OrderModel }) {
  const rating = order.customerRating as number;
  return (
    <Pressable
      onPress={() => void router.push(`/order-details/${order.id}`)}
      style={{ padding: 14, borderRadius: 12, borderWidth: 1, borderColor: GREY_300 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {Array.from({ length: 5 }, (_, i) => (
          <Icon key={i} name={i < Math.round(rating) ? 'star' : 'star_border'} size={18} color={AppColors.rating} />
        ))}
        <View style={{ flex: 1 }} />
        <Text style={{ fontSize: 12, color: GREY_600 }}>{formatDayTime(order.createdAt)}</Text>
      </View>
      {order.customerRatingComment.length > 0 ? (
        <>
          <View style={{ height: 8 }} />
          <Text style={{ fontSize: 14 }}>{`"${order.customerRatingComment}"`}</Text>
        </>
      ) : null}
      <View style={{ height: 8 }} />
      <Text style={{ fontSize: 12, color: GREY_600 }}>{`${order.customerName} · Order #${order.displayId}`}</Text>
    </Pressable>
  );
}

function EmptyState({
  theme,
  title,
  subtitle,
  icon,
  fill = false,
}: {
  theme: AppThemeData;
  title: string;
  subtitle?: string;
  icon?: string;
  /** Flutter's Center filled the Expanded when not inside a ListView. */
  fill?: boolean;
}) {
  return (
    <View
      style={{
        flex: fill ? 1 : undefined,
        backgroundColor: theme.cardColor,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.3),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View style={{ padding: 24, alignItems: 'center' }}>
        {icon != null ? (
          <>
            <Icon name={icon} size={40} color={withAlpha(theme.colorScheme.onSurface, 0.3)} />
            <View style={{ height: 16 }} />
          </>
        ) : null}
        <Text
          style={{
            textAlign: 'center',
            color: theme.isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
            fontSize: 16,
            fontWeight: '500',
          }}
        >
          {title}
        </Text>
        {subtitle != null ? (
          <>
            <View style={{ height: 8 }} />
            <Text style={{ textAlign: 'center', color: withAlpha(theme.colorScheme.onSurface, 0.5), fontSize: 13 }}>
              {subtitle}
            </Text>
          </>
        ) : null}
      </View>
    </View>
  );
}
