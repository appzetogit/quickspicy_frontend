import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { AppRefreshIndicator } from '../../../../core/widgets/app_refresh_indicator';
import { OrderModel } from '../../domain/order_model';
import { orderHistoryControllerProvider } from '../controllers/order_history_controller';
import { OrderRatingStrip } from '../widgets/order_rating_strip';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';
import { rupees } from '../../../../core/utils/money';

const _MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** DateFormat('d MMM,\nh:mm a'). */
function _formatDate(d: Date): string {
  const h = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${_MONTHS[d.getMonth()]},\n${h}:${m} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

export function OrderHistoryScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (debounce.current) clearTimeout(debounce.current);
    },
    [],
  );

  const onSearchChanged = (value: string) => {
    setSearch(value);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => {
      void ref.read(orderHistoryControllerProvider.notifier).search(value.trim());
    }, 400);
  };

  const restaurantName = useWatch(restaurantProfileControllerProvider).value?.restaurantName ?? '—';
  const ordersAsync = useWatch(orderHistoryControllerProvider);

  const isDark = theme.isDark;
  const secondary = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const onSurface = theme.colorScheme.onSurface;
  const softDivider = withAlpha(theme.dividerColor, 0.5);

  const buildTag = (text: string, color: string) => (
    <View key={text} style={{ paddingHorizontal: 8, paddingVertical: 4, backgroundColor: color, borderRadius: 4 }}>
      <Text style={{ color: Colors.white, fontSize: 10, fontWeight: 'bold' }}>{text}</Text>
    </View>
  );

  const buildOrderCard = (order: OrderModel) => (
    <View
      style={{
        backgroundColor: theme.cardColor,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: softDivider,
        overflow: 'hidden',
      }}
    >
      <Pressable
        onPress={() => void router.push(`/order-details/${order.id}`)}
        android_ripple={{ color: withAlpha(onSurface, 0.08) }}
        style={{ padding: 16 }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {buildTag(order.orderStatus.replace(/_/g, ' ').toUpperCase(), order.isCancelled ? '#4A5568' : AppColors.primary)}
            {order.sendCutlery ? buildTag('CUTLERY', '#8B5CF6') : null}
            {order.isAllVeg ? buildTag('VEG ONLY', '#10B981') : null}
          </View>
          <View style={{ width: 8 }} />
          <Text style={{ textAlign: 'right', color: secondary, fontSize: 12 }}>{_formatDate(order.createdAt)}</Text>
        </View>
        <View style={{ height: 16 }} />
        <Text style={{ fontWeight: 'bold', fontSize: 16, color: onSurface }}>{order.displayId}</Text>
        <View style={{ height: 12 }} />
        <Text style={{ fontSize: 14, color: secondary }}>{`Ordered by ${order.customerName}`}</Text>
        <View style={{ height: 16 }} />
        <View style={{ height: 1, backgroundColor: softDivider }} />
        <View style={{ height: 16 }} />
        {order.items.map((item, i) => (
          <Text key={i} style={{ paddingBottom: 4, fontSize: 14, color: onSurface }}>
            {`${item.quantity} x ${item.name}`}
          </Text>
        ))}
        <OrderRatingStrip order={order} />
        <View style={{ height: 8 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: 12, color: withAlpha(onSurface, 0.6) }}>{`Payment: ${order.paymentMethod}`}</Text>
          <Text style={{ fontWeight: 'bold', fontSize: 16, color: onSurface }}>
            {`₹${rupees(order.finance.netPayout)}`}
          </Text>
        </View>
      </Pressable>
    </View>
  );

  const onRefresh = () => ref.read(orderHistoryControllerProvider.notifier).refresh();

  const list = ordersAsync.when({
    loading: () => (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={AppColors.primary} />
      </View>
    ),
    error: (error) => (
      <AppRefreshIndicator
        onRefresh={onRefresh}
        child={
          <ScrollView>
            <Text style={{ padding: 24, textAlign: 'center' }}>
              {error instanceof ApiException ? error.message : 'Failed to load orders.'}
            </Text>
          </ScrollView>
        }
      />
    ),
    data: (page) =>
      page.orders.length === 0 ? (
        <AppRefreshIndicator
          onRefresh={onRefresh}
          child={
            <ScrollView>
              <View style={{ paddingVertical: 80, paddingHorizontal: 24, alignItems: 'center' }}>
                <Text style={{ color: secondary }}>No orders found.</Text>
              </View>
            </ScrollView>
          }
        />
      ) : (
        <AppRefreshIndicator
          onRefresh={onRefresh}
          child={
            <FlatList
              data={page.orders}
              keyExtractor={(o) => o.id}
              contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8 }}
              ItemSeparatorComponent={() => <View style={{ height: 16 }} />}
              renderItem={({ item }) => buildOrderCard(item)}
            />
          }
        />
      ),
  });

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      {/* AppBar */}
      <View style={{ paddingTop: insets.top, backgroundColor: theme.scaffoldBackgroundColor }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
            onPress={() => {
              if (router.canPop()) router.pop();
            }}
          >
            <Icon name="arrow_back" color={onSurface} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            <Text style={{ color: AppColors.textSecondaryLight, fontSize: 13 }}>Showing order history for</Text>
            <Text style={{ color: onSurface, fontWeight: 'bold', fontSize: 18 }} numberOfLines={1}>
              {restaurantName}
            </Text>
          </View>
        </View>
      </View>
      {/* Search bar */}
      <View style={{ padding: 16 }}>
        <View
          style={{
            height: 48,
            backgroundColor: theme.cardColor,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: softDivider,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <View style={{ width: 48, alignItems: 'center' }}>
            <Icon name="search" color={secondary} />
          </View>
          <TextInput
            value={search}
            onChangeText={onSearchChanged}
            placeholder="Search by order ID"
            placeholderTextColor={secondary}
            returnKeyType="search"
            // 14 + 14 padding left 20dp of a 48dp box for 16sp Poppins, so the
            // placeholder and typed text sat low and clipped. Fill the box
            // and centre the line instead.
            style={{
              flex: 1,
              height: '100%',
              paddingVertical: 0,
              paddingLeft: 0,
              paddingRight: 12,
              fontSize: 14,
              textAlignVertical: 'center',
              includeFontPadding: false,
              color: onSurface,
            }}
          />
        </View>
      </View>
      <View style={{ flex: 1 }}>{list}</View>
    </View>
  );
}
