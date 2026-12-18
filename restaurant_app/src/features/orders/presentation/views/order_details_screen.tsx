import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { showDialog, showSnackBar } from '../../../../ui/overlay';
import { useProviderRef } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { QuickDeliveryBadge } from '../../../../core/widgets/quick_delivery_badge';
import { AppRefreshIndicator } from '../../../../core/widgets/app_refresh_indicator';
import { orderRepositoryProvider } from '../../data/order_repository';
import { OrderModel } from '../../domain/order_model';
import { liveOrdersControllerProvider } from '../controllers/live_orders_controller';
import { rupees } from '../../../../core/utils/money';

const _MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** DateFormat('d MMM  •  h:mm a'). */
function _formatDate(d: Date): string {
  const h = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${_MONTHS[d.getMonth()]}  •  ${h}:${m} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

/** `e.apiMessage(fallback)` from api_exception.dart. */
function _apiMessage(e: unknown, fallback: string): string {
  if (e instanceof ApiException) return e.message;
  const inner = (e as { error?: unknown } | null)?.error;
  if (inner instanceof ApiException) return inner.message;
  return fallback;
}

export interface OrderDetailsScreenProps {
  orderId: string;
}

/**
 * Destination for FCM/local-notification taps (`new_order`,
 * `order_status_update`) and for anyone deep-linking to a single order —
 * the notification payload only carries an id, so this screen is
 * responsible for resolving it to a full [OrderModel].
 */
export function OrderDetailsScreen({ orderId }: OrderDetailsScreenProps) {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [order, setOrder] = useState<OrderModel | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    // Fast path: the order is very likely already sitting in the live-orders
    // cache (socket/FCM just refreshed it) — avoids a spinner for the common
    // case of tapping a notification while the app is warm.
    const cached = ref.read(liveOrdersControllerProvider).value;
    const match = cached?.filter((o) => o.id === orderId || o.displayId === orderId);
    if (match != null && match.length > 0) {
      setOrder(match[0]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const fetched = await ref.read(orderRepositoryProvider).getById(orderId);
      if (!mountedRef.current) return;
      setOrder(fetched);
      setLoading(false);
    } catch (e) {
      if (!mountedRef.current) return;
      setError(e ?? new Error('Failed to load order.'));
      setLoading(false);
    }
  }, [orderId, ref]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateStatus = async (newStatus: string) => {
    const current = order;
    if (current == null) return;
    try {
      const repo = ref.read(orderRepositoryProvider);
      let updated = await repo.updateStatus(current.id, newStatus);
      // "Accept & Prepare", as on the home card (live_orders_controller).
      if (newStatus === 'confirmed') updated = await repo.updateStatus(current.id, 'preparing').catch(() => updated);
      await ref.read(liveOrdersControllerProvider.notifier).refresh();
      if (!mountedRef.current) return;
      setOrder(updated);
    } catch (e) {
      if (!mountedRef.current) return;
      const message = _apiMessage(e, 'Failed to update order. Please try again.');
      showSnackBar({ message, backgroundColor: AppColors.error });
    }
  };

  const isDarkMode = theme.isDark;
  const cardColor = isDarkMode ? AppColors.surfaceDark : Colors.white;

  const buildActions = (o: OrderModel): React.ReactNode => {
    switch (o.orderStatus) {
      case 'created':
        return (
          <View style={{ flexDirection: 'row' }}>
            <Pressable
              style={{
                flex: 1,
                paddingVertical: 16,
                borderRadius: 30,
                borderWidth: 1,
                borderColor: AppColors.error,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              onPress={async () => {
                const confirmed = await _confirmReject();
                if (confirmed === true) await updateStatus('cancelled_by_restaurant');
              }}
            >
              <Icon name="close" size={18} color={AppColors.error} />
              <View style={{ width: 8 }} />
              <Text style={{ fontSize: 16, fontWeight: 'bold', color: AppColors.error }}>Reject</Text>
            </Pressable>
            <View style={{ width: 16 }} />
            <Pressable
              style={{
                flex: 1,
                paddingVertical: 16,
                borderRadius: 30,
                backgroundColor: AppColors.primary,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              onPress={() => void updateStatus('confirmed')}
            >
              <Icon name="check" size={18} color={Colors.white} />
              <View style={{ width: 8 }} />
              <Text style={{ fontSize: 16, fontWeight: 'bold', color: Colors.white }}>Accept &amp; Prepare</Text>
            </Pressable>
          </View>
        );
      case 'confirmed':
      case 'preparing':
        return <_PrimaryButton label="Ready for Pickup" onPress={() => void updateStatus('ready_for_pickup')} />;
      default:
        if (o.isCancelled) {
          return (
            <Text style={{ color: AppColors.error, fontSize: 14 }}>
              {o.cancellationReason.length > 0 ? `Cancelled: ${o.cancellationReason}` : 'Cancelled'}
            </Text>
          );
        }
        return null;
    }
  };

  const buildContent = (o: OrderModel) => (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <_StatusHeaderCard order={o} cardColor={cardColor} />

      {/* Only once the customer has actually rated — absent means not yet
          rated, which is not the same as a bad score. */}
      {o.customerRating != null ? (
        <>
          <View style={{ height: 16 }} />
          <_SectionCard cardColor={cardColor} title="Customer rating" icon="star_outline_rounded">
            <View style={{ alignItems: 'flex-start' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {Array.from({ length: 5 }, (_, i) => {
                  const filled = i < Math.round(o.customerRating!);
                  return (
                    <Icon
                      key={i}
                      name={filled ? 'star_rounded' : 'star_outline_rounded'}
                      size={22}
                      color={filled ? AppColors.rating : Colors.grey}
                    />
                  );
                })}
                <View style={{ width: 8 }} />
                <Text style={{ fontSize: 15, fontWeight: 'bold' }}>{o.customerRating.toFixed(1)}</Text>
              </View>
              {o.customerRatingComment.length > 0 ? (
                <>
                  <View style={{ height: 8 }} />
                  <Text style={{ fontSize: 13.5, fontStyle: 'italic', lineHeight: 13.5 * 1.35 }}>
                    {`"${o.customerRatingComment}"`}
                  </Text>
                </>
              ) : null}
            </View>
          </_SectionCard>
        </>
      ) : null}

      <View style={{ height: 16 }} />
      <_SectionCard cardColor={cardColor} title="Customer" icon="person_outline">
        <CustomerInfo order={o} />
      </_SectionCard>
      {!o.deliveryAddress.isEmpty ? (
        <>
          <View style={{ height: 16 }} />
          <_SectionCard cardColor={cardColor} title="Delivery address" icon="location_on_outlined">
            <AddressInfo order={o} />
          </_SectionCard>
        </>
      ) : null}
      {o.hasRider ? (
        <>
          <View style={{ height: 16 }} />
          <_SectionCard cardColor={cardColor} title="Delivery partner" icon="delivery_dining_outlined">
            <RiderInfo order={o} />
          </_SectionCard>
        </>
      ) : !o.isCancelled && ['confirmed', 'preparing', 'ready_for_pickup'].includes(o.orderStatus) ? (
        <>
          <View style={{ height: 16 }} />
          <_SectionCard cardColor={cardColor} title="Delivery partner" icon="delivery_dining_outlined">
            <Text style={{ fontSize: 14, fontStyle: 'italic', color: Colors.grey }}>
              {o.riderAccepted ? 'Delivery partner assigned' : 'Assigning delivery partner…'}
            </Text>
          </_SectionCard>
        </>
      ) : null}
      <View style={{ height: 16 }} />
      <_SectionCard cardColor={cardColor} title="Items" icon="receipt_long_outlined">
        <ItemsList order={o} />
      </_SectionCard>
      <View style={{ height: 16 }} />
      <_SectionCard cardColor={cardColor} title="Your earning" icon="payments_outlined">
        <BillDetails order={o} />
      </_SectionCard>
      {o.note.length > 0 || o.deliveryInstructions.length > 0 ? (
        <>
          <View style={{ height: 16 }} />
          <_SectionCard cardColor={cardColor} title="Notes" icon="sticky_note_2_outlined">
            <View style={{ alignItems: 'flex-start' }}>
              {o.note.length > 0 ? <Text style={{ fontSize: 14 }}>{o.note}</Text> : null}
              {o.note.length > 0 && o.deliveryInstructions.length > 0 ? <View style={{ height: 8 }} /> : null}
              {o.deliveryInstructions.length > 0 ? (
                <Text style={{ fontSize: 14 }}>{`Delivery instructions: ${o.deliveryInstructions}`}</Text>
              ) : null}
            </View>
          </_SectionCard>
        </>
      ) : null}
      <View style={{ height: 24 }} />
      {buildActions(o)}
      <View style={{ height: 24 }} />
    </ScrollView>
  );

  let body: React.ReactNode;
  if (loading) {
    body = (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={AppColors.primary} />
      </View>
    );
  } else if (error != null) {
    body = (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ padding: 24, alignItems: 'center' }}>
          <Text style={{ textAlign: 'center' }}>
            {error instanceof ApiException ? error.message : 'Failed to load order.'}
          </Text>
          <View style={{ height: 16 }} />
          <Pressable
            onPress={() => void load()}
            style={{
              paddingHorizontal: 24,
              paddingVertical: 10,
              borderRadius: 20,
              backgroundColor: theme.cardColor,
              elevation: 1,
              shadowColor: Colors.black,
              shadowOpacity: 0.15,
              shadowRadius: 1.5,
              shadowOffset: { width: 0, height: 1 },
            }}
          >
            <Text style={{ color: AppColors.primary, fontWeight: '500' }}>Retry</Text>
          </Pressable>
        </View>
      </View>
    );
  } else if (order == null) {
    body = (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text>Order not found.</Text>
      </View>
    );
  } else {
    body = <AppRefreshIndicator onRefresh={load} child={buildContent(order)} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      <View
        style={{
          paddingTop: insets.top,
          backgroundColor: theme.appBar.backgroundColor,
        }}
      >
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
            onPress={() => (router.canPop() ? router.pop() : router.go('/orders'))}
          >
            <Icon name="arrow_back" color={theme.appBar.foregroundColor} />
          </Pressable>
          <Text style={[theme.appBar.titleStyle, { flex: 1 }]} numberOfLines={1}>
            {order != null ? `Order ${order.displayId}` : 'Order Details'}
          </Text>
        </View>
      </View>
      {body}
    </View>
  );
}

function _confirmReject(): Promise<boolean | undefined> {
  return showDialog<boolean>({
    builder: (close) => (
      <View>
        <Text style={{ fontSize: 24 }}>Reject this order?</Text>
        <View style={{ height: 16 }} />
        <Text>The customer will be notified and refunded per policy.</Text>
        <View style={{ height: 24 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Pressable style={{ paddingHorizontal: 12, paddingVertical: 10 }} onPress={() => close(false)}>
            <Text style={{ color: AppColors.primary, fontWeight: '500' }}>Cancel</Text>
          </Pressable>
          <Pressable style={{ paddingHorizontal: 12, paddingVertical: 10 }} onPress={() => close(true)}>
            <Text style={{ color: Colors.red, fontWeight: '500' }}>Reject</Text>
          </Pressable>
        </View>
      </View>
    ),
  });
}

function _PrimaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        width: '100%',
        paddingVertical: 16,
        borderRadius: 30,
        backgroundColor: AppColors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 1,
        shadowColor: Colors.black,
        shadowOpacity: 0.15,
        shadowRadius: 1.5,
        shadowOffset: { width: 0, height: 1 },
      }}
    >
      <Text style={{ fontSize: 16, fontWeight: 'bold', color: Colors.white }}>{label}</Text>
    </Pressable>
  );
}

function _statusColor(status: string): string {
  switch (status) {
    case 'created':
    case 'confirmed':
      return AppColors.primary;
    case 'preparing':
      return AppColors.rating;
    case 'ready_for_pickup':
    case 'reached_pickup':
    case 'picked_up':
    case 'reached_drop':
      return Colors.blue;
    case 'delivered':
      return AppColors.success;
    default:
      return AppColors.error;
  }
}

function _statusLabel(status: string): string {
  switch (status) {
    case 'created':
      return 'Awaiting acceptance';
    case 'confirmed':
      return 'Accepted';
    case 'preparing':
      return 'Preparing';
    case 'ready_for_pickup':
      return 'Ready for pickup';
    case 'reached_pickup':
      return 'Rider at restaurant';
    case 'picked_up':
      return 'Out for delivery';
    case 'reached_drop':
      return 'Arriving';
    case 'delivered':
      return 'Delivered';
    case 'cancelled_by_user':
      return 'Cancelled by customer';
    case 'cancelled_by_restaurant':
      return 'Cancelled by restaurant';
    case 'cancelled_by_admin':
      return 'Cancelled';
    default:
      return status;
  }
}

function _StatusHeaderCard({ order, cardColor }: { order: OrderModel; cardColor: string }) {
  const color = _statusColor(order.orderStatus);
  return (
    <View style={{ padding: 20, backgroundColor: cardColor, borderRadius: 24 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 6,
            backgroundColor: withAlpha(color, 0.12),
            borderRadius: 12,
          }}
        >
          <Text style={{ color, fontSize: 12, fontWeight: 'bold' }}>{_statusLabel(order.orderStatus)}</Text>
        </View>
        <Text style={{ color: Colors.grey, fontSize: 12 }}>{_formatDate(order.createdAt)}</Text>
      </View>
      <View style={{ height: 16 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ fontSize: 20, fontWeight: '900' }}>{order.displayId}</Text>
        <View style={{ flex: 1 }} />
        <Text style={{ fontSize: 20, fontWeight: '900' }}>{`₹${rupees(order.finance.netPayout)}`}</Text>
      </View>
      {order.etaLabel != null ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
          <Icon name="access_time" size={16} color={AppColors.primary} />
          <View style={{ width: 6 }} />
          <Text style={{ color: AppColors.primary, fontWeight: '600', fontSize: 13 }}>{order.etaLabel}</Text>
        </View>
      ) : null}
      {order.orderStatus === 'created' && order.acceptanceDeadlineAt != null ? (
        <>
          <View style={{ height: 12 }} />
          <AcceptanceCountdown deadline={order.acceptanceDeadlineAt} />
        </>
      ) : null}
    </View>
  );
}

export interface AcceptanceCountdownProps {
  deadline: Date;
}

export function AcceptanceCountdown({ deadline }: AcceptanceCountdownProps) {
  const [remaining, setRemaining] = useState(() => deadline.getTime() - Date.now());

  useEffect(() => {
    // Future.doWhile: tick every second until the deadline passes.
    const timer = setInterval(() => {
      const next = deadline.getTime() - Date.now();
      setRemaining(next);
      if (next < 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline]);

  if (remaining < 0) return null;
  const minutes = String(Math.floor(remaining / 60000) % 60).padStart(2, '0');
  const seconds = String(Math.floor(remaining / 1000) % 60).padStart(2, '0');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Icon name="timer_outlined" size={16} color={AppColors.error} />
      <View style={{ width: 6 }} />
      <Text style={{ color: AppColors.error, fontWeight: 'bold', fontSize: 13 }}>
        {`Accept within ${minutes}:${seconds}`}
      </Text>
    </View>
  );
}

function _SectionCard({
  cardColor,
  title,
  icon,
  children,
}: {
  cardColor: string;
  title: string;
  icon: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ width: '100%', padding: 20, backgroundColor: cardColor, borderRadius: 24 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name={icon} size={18} color={AppColors.primary} />
        <View style={{ width: 8 }} />
        <Text style={{ fontWeight: '700', fontSize: 15 }}>{title}</Text>
      </View>
      <View style={{ height: 14 }} />
      {children}
    </View>
  );
}

export interface OrderInfoProps {
  order: OrderModel;
}

export function CustomerInfo({ order }: OrderInfoProps) {
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ flex: 1, alignItems: 'flex-start' }}>
        <Text style={{ fontSize: 15, fontWeight: '600' }}>{order.customerName}</Text>
      </View>
    </View>
  );
}

export function AddressInfo({ order }: OrderInfoProps) {
  const address = order.deliveryAddress;
  return (
    <View style={{ alignItems: 'flex-start' }}>
      {address.label.length > 0 ? (
        <View
          style={{
            marginBottom: 6,
            paddingHorizontal: 8,
            paddingVertical: 3,
            backgroundColor: withAlpha(AppColors.primary, 0.1),
            borderRadius: 8,
          }}
        >
          <Text style={{ color: AppColors.primary, fontSize: 11, fontWeight: 'bold' }}>{address.label}</Text>
        </View>
      ) : null}
      <Text style={{ fontSize: 14 }}>{address.fullAddress}</Text>
    </View>
  );
}

export function RiderInfo({ order }: OrderInfoProps) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ flex: 1, alignItems: 'flex-start' }}>
        <Text style={{ fontSize: 15, fontWeight: '600' }}>{order.riderName}</Text>
        {order.riderPhone.length > 0 ? (
          <>
            <View style={{ height: 4 }} />
            <Text style={{ color: Colors.grey, fontSize: 13 }}>{order.riderPhone}</Text>
          </>
        ) : null}
      </View>
      {order.riderRating != null ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Icon name="star" size={16} color={AppColors.rating} />
          <View style={{ width: 4 }} />
          <Text style={{ fontWeight: 'bold', fontSize: 13 }}>{order.riderRating.toFixed(1)}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Flutter `Divider(height: h)`: a 1px line centred in [h]. */
function _Divider({ height }: { height: number }) {
  const theme = useAppTheme();
  return (
    <View style={{ height, justifyContent: 'center', alignSelf: 'stretch' }}>
      <View style={{ height: 1, backgroundColor: theme.dividerColor }} />
    </View>
  );
}

export function ItemsList({ order }: OrderInfoProps) {
  return (
    <View>
      {order.items.map((item, i) => (
        <View key={i} style={{ paddingBottom: 12, flexDirection: 'row', alignItems: 'flex-start' }}>
          <Icon
            name={item.isVeg ? 'circle_outlined' : 'change_history'}
            size={14}
            color={item.isVeg ? Colors.green : Colors.red}
          />
          <View style={{ width: 8 }} />
          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            <Text style={{ fontSize: 14 }}>{`${item.quantity} x ${item.name}`}</Text>
            {item.variantName.length > 0 ? (
              <Text style={{ paddingTop: 2, color: Colors.grey, fontSize: 12 }}>{item.variantName}</Text>
            ) : null}
            {item.addons.length > 0 ? (
              <Text style={{ paddingTop: 2, color: Colors.grey, fontSize: 12 }}>{`Add-ons: ${item.addonsLabel}`}</Text>
            ) : null}
            {item.notes.length > 0 ? (
              <Text style={{ paddingTop: 2, color: Colors.grey, fontSize: 12, fontStyle: 'italic' }}>
                {`Note: ${item.notes}`}
              </Text>
            ) : null}
          </View>
          <Text style={{ fontSize: 14, fontWeight: '600' }}>{`₹${rupees(item.price * item.quantity)}`}</Text>
        </View>
      ))}
      {order.pricing.isQuickDelivery ? (
        <>
          <_Divider height={8} />
          <View style={{ alignItems: 'flex-start' }}>
            <QuickDeliveryBadge large />
          </View>
        </>
      ) : null}
      {order.sendCutlery ? (
        <>
          <_Divider height={8} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="restaurant_outlined" size={16} color={Colors.grey} />
            <View style={{ width: 8 }} />
            <Text style={{ fontSize: 13, color: Colors.grey }}>Cutlery requested</Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

/**
 * The restaurant's side of the order only: item value, minus QuickSpicy's
 * commission, equals the payout. The customer's delivery fee, tax and tip
 * go to the rider / government / platform and are not shown here.
 */
export function BillDetails({ order }: OrderInfoProps) {
  const f = order.finance;
  const pct = f.commissionPercent;

  const row = (label: string, amount: number, { deduct = false }: { deduct?: boolean } = {}) => {
    if (amount === 0) return null;
    return (
      <View style={{ paddingBottom: 8, flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: Colors.grey, fontSize: 14 }}>{label}</Text>
        <Text style={[{ fontSize: 14 }, deduct ? { color: AppColors.error } : null]}>
          {`${deduct ? '- ' : ''}₹${rupees(amount)}`}
        </Text>
      </View>
    );
  };

  return (
    <View>
      {row('Item total', f.itemTotal)}
      {row('Packaging fee', f.packagingFee)}
      {row(
        pct == null
          ? 'QuickSpicy commission'
          : `QuickSpicy commission (${pct.toFixed(pct % 1 === 0 ? 0 : 1)}%)`,
        f.commission,
        { deduct: true },
      )}
      {row(
        order.pricing.couponCode.length > 0
          ? `Your coupon share (${order.pricing.couponCode})`
          : 'Your coupon share',
        f.discountShare,
        { deduct: true },
      )}
      <_Divider height={20} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontWeight: '700', fontSize: 15 }}>You receive</Text>
        <Text style={{ fontWeight: '900', fontSize: 18 }}>{`₹${rupees(f.netPayout)}`}</Text>
      </View>
      {f.isSettled ? (
        <>
          <View style={{ height: 6 }} />
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ color: AppColors.success, fontSize: 12, fontWeight: '600' }}>Settled ✓</Text>
          </View>
        </>
      ) : null}
      <View style={{ height: 12 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: Colors.grey, fontSize: 13 }}>Payment method</Text>
        <Text style={{ fontSize: 13, fontWeight: '600' }}>
          {order.paymentMethod.length === 0 ? '—' : order.paymentMethod.toUpperCase()}
        </Text>
      </View>
    </View>
  );
}
