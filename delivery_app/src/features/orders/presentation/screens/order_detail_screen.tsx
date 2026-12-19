import React from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { useWatch } from '../../../../core/state/riverpod';
import { useIsDarkMode } from '../../../../presentation/branding/app_theme';
import { Colors } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../core/theme/app_colors';
import { indianPhone } from '../../../../core/utils/indian_phone';
import { ordersControllerProvider } from '../../application/orders_controller';
import { OrdersLoaded } from '../../application/orders_state';
import { formatClock, formatEtaMins, type DeliveryOrder } from '../../data/models/delivery_order';
import { useLiveDistanceKm } from '../use_live_distance';
import { ProductLineTile } from '../widgets/product_line_tile';
import { rupees } from '../../../../core/utils/money';

enum StepState {
  done = 'done',
  current = 'current',
  pending = 'pending',
}

interface TimelineStep {
  title: string;
  subtitle: string;
  icon: string;
  state: StepState;
}

function buildSteps(order: DeliveryOrder): TimelineStep[] {
  const phases = ['en_route_to_pickup', 'at_pickup', 'en_route_to_delivery', 'at_drop'];
  const phaseIndex = phases.indexOf(order.currentPhase);

  const otpDone = !order.dropOtpRequired || order.dropOtpVerified;
  const paymentDone = order.isPaid;
  const atDrop = phaseIndex >= 3;

  const steps: TimelineStep[] = [
    {
      title: 'Order Accepted',
      subtitle: 'You accepted this delivery',
      icon: 'check_circle_outline',
      state: StepState.done,
    },
    {
      title: 'Reached Store',
      subtitle: 'Arrived at pickup location',
      icon: 'storefront_outlined',
      state: phaseIndex >= 1 ? StepState.done : StepState.pending,
    },
    {
      title: 'Order Picked Up',
      subtitle: 'Collected order from store',
      icon: 'shopping_bag_outlined',
      state: phaseIndex >= 2 ? StepState.done : StepState.pending,
    },
    {
      title: 'Reached Customer',
      subtitle: 'Arrived at delivery location',
      icon: 'location_on_outlined',
      state: atDrop ? StepState.done : StepState.pending,
    },
    ...(order.dropOtpRequired
      ? [
          {
            title: 'OTP Verified',
            subtitle: otpDone ? 'Delivery OTP confirmed' : 'Ask customer for the OTP',
            icon: 'password_outlined',
            state: otpDone ? StepState.done : atDrop ? StepState.current : StepState.pending,
          },
        ]
      : []),
    {
      title: 'Payment Collected',
      subtitle: paymentDone
        ? 'Payment received'
        : order.isCashOnDelivery
          ? 'Collect cash from customer'
          : 'Awaiting payment',
      icon: 'payments_outlined',
      state: paymentDone ? StepState.done : atDrop && otpDone ? StepState.current : StepState.pending,
    },
    {
      title: 'Delivery Completed',
      subtitle: 'Mark the order as delivered',
      icon: 'flag_outlined',
      state: atDrop && otpDone && paymentDone ? StepState.current : StepState.pending,
    },
  ];

  return steps;
}

async function dial(phone: string) {
  if (phone.length === 0) return;
  const uri = `tel:${indianPhone(phone)}`;
  if (await Linking.canOpenURL(uri)) await Linking.openURL(uri);
}

export function OrderDetailScreen() {
  const insets = useSafeAreaInsets();
  const isDarkMode = useIsDarkMode();
  const textColor = isDarkMode ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
  const subTextColor = isDarkMode ? Colors.grey400 : Colors.grey600;
  const background = isDarkMode ? AppColors.darkBackground : AppColors.lightBackground;
  const surface = isDarkMode ? AppColors.darkSurface : AppColors.lightSurface;
  const divider = isDarkMode ? AppColors.darkBorder : AppColors.lightBorder;

  const ordersState = useWatch(ordersControllerProvider);
  const order = ordersState instanceof OrdersLoaded ? ordersState.currentOrder : null;

  const sectionCard = (child: React.ReactNode) => (
    <View style={{ width: '100%', padding: r(16), backgroundColor: surface, borderRadius: r(20) }}>{child}</View>
  );

  const sectionTitle = (title: string) => (
    <Text style={{ fontWeight: '800', fontSize: sp(15), color: textColor }}>{title}</Text>
  );

  const infoRow = (
    icon: string,
    text: string,
    color: string,
    { bold = false, onTap }: { bold?: boolean; onTap?: () => void } = {},
  ) => {
    const row = (
      <View style={{ paddingVertical: h(4), flexDirection: 'row', alignItems: 'flex-start' }}>
        <Icon name={icon} size={sp(15)} color={color} />
        <View style={{ width: w(8) }} />
        <Text
          style={{
            flex: 1,
            fontSize: sp(13),
            color,
            fontWeight: bold ? '700' : '500',
            textDecorationLine: onTap != null ? 'underline' : 'none',
          }}
        >
          {text}
        </Text>
      </View>
    );
    return onTap != null ? <Pressable onPress={onTap}>{row}</Pressable> : row;
  };

  const statColumn = (label: string, value: string) => (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ fontSize: sp(14), fontWeight: '800', color: textColor }}>{value}</Text>
      <View style={{ height: h(2) }} />
      <Text style={{ fontSize: sp(11), color: subTextColor }}>{label}</Text>
    </View>
  );

  const steps = order != null ? buildSteps(order) : [];
  const eta = order?.eta ?? null;

  // Only the next stop: the restaurant until pickup, then the customer. Live
  // from GPS; the order's own figure for that leg while there is no fix.
  const liveKm = useLiveDistanceKm(order?.activeDestination);
  const nextStopKm =
    liveKm ?? (order == null ? null : order.isPickupPhase ? order.pickupDistanceKm : order.tripDistanceKm);

  return (
    <View style={{ flex: 1, backgroundColor: background }}>
      {/* AppBar */}
      <View style={{ paddingTop: insets.top, backgroundColor: background }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable onPress={() => router.pop()} hitSlop={8} style={{ padding: 12, marginLeft: 4 }}>
            <Icon name="arrow_back" color={textColor} size={24} />
          </Pressable>
          {/* Shrinks to fit: the title bar cut long ids off with "…". */}
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ flex: 1, marginLeft: 16, marginRight: 16, color: textColor, fontWeight: '800', fontSize: sp(16) }}
          >
            {order != null ? `Order #${order.orderCode}` : 'Order Details'}
          </Text>
        </View>
      </View>
      {order == null ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: subTextColor, fontSize: sp(14) }}>No active order</Text>
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: w(16), paddingBottom: w(16) + insets.bottom }}>
          {sectionCard(
            <>
              <Text style={{ fontWeight: '800', fontSize: sp(15), color: textColor }}>Delivery Progress</Text>
              <View style={{ height: h(12) }} />
              {steps.map((step, i) => (
                <TimelineTile
                  key={i}
                  step={step}
                  isLast={i === steps.length - 1}
                  textColor={textColor}
                  subTextColor={subTextColor}
                />
              ))}
            </>,
          )}
          <View style={{ height: h(16) }} />
          {sectionCard(
            <>
              {sectionTitle('Store')}
              <View style={{ height: h(8) }} />
              {infoRow('storefront_outlined', order.store.name, textColor, { bold: true })}
              {order.store.address.length > 0 && infoRow('place_outlined', order.store.address, subTextColor)}
              {order.store.phone != null &&
                order.store.phone.length > 0 &&
                infoRow('call_outlined', order.store.phone, subTextColor, {
                  onTap: () => void dial(order.store.phone!),
                })}
            </>,
          )}
          <View style={{ height: h(16) }} />
          {sectionCard(
            <>
              {sectionTitle('Customer')}
              <View style={{ height: h(8) }} />
              {infoRow('person_outline', order.customerName, textColor, { bold: true })}
              {order.deliveryAddress.fullAddress.length > 0 &&
                infoRow('place_outlined', order.deliveryAddress.fullAddress, subTextColor)}
              {order.customerPhone.length > 0 &&
                infoRow('call_outlined', order.customerPhone, subTextColor, {
                  onTap: () => void dial(order.customerPhone),
                })}
              {order.deliveryInstructions != null &&
                order.deliveryInstructions.length > 0 &&
                infoRow('note_outlined', order.deliveryInstructions, subTextColor)}
            </>,
          )}
          <View style={{ height: h(16) }} />
          {sectionCard(
            <>
              {sectionTitle(order.itemsSummary)}
              <View style={{ height: h(4) }} />
              {order.items.map((item, i) => (
                <ProductLineTile key={i} item={item} dense />
              ))}
              {order.storeNote != null && order.storeNote.length > 0 && (
                <>
                  <View style={{ height: h(8) }} />
                  {infoRow('storefront_outlined', order.storeNote, subTextColor)}
                </>
              )}
              {/* Divider(height: 24.h) */}
              <View style={{ height: h(24), justifyContent: 'center' }}>
                <View style={{ height: 1, backgroundColor: divider }} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: sp(14), fontWeight: '800', color: textColor }}>Total</Text>
                <Text style={{ fontSize: sp(14), fontWeight: '800', color: AppColors.primary }}>
                  {rupees(order.total)}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: sp(12), color: subTextColor }}>Payment</Text>
                <Text style={{ fontSize: sp(12), fontWeight: '700', color: subTextColor }}>
                  {order.isCashOnDelivery
                    ? order.isPaid
                      ? 'Cash · Collected'
                      : 'Cash on Delivery'
                    : order.isPaid
                      ? 'Paid Online'
                      : 'Payment Pending'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: sp(12), color: subTextColor }}>Your Earning</Text>
                <Text style={{ fontSize: sp(12), fontWeight: '700', color: subTextColor }}>
                  {rupees(order.riderEarning)}
                </Text>
              </View>
            </>,
          )}
          {/* Zero means the server did not send it — no "0.0 km" tiles. */}
          {((nextStopKm ?? 0) > 0 || eta != null) && (
            <>
              <View style={{ height: h(16) }} />
              {sectionCard(
                <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
                  {(nextStopKm ?? 0) > 0 &&
                    statColumn(order.isPickupPhase ? 'To Restaurant' : 'To Customer', `${nextStopKm!.toFixed(1)} km`)}
                  {eta != null && statColumn(`ETA · by ${formatClock(eta.at)}`, formatEtaMins(eta.mins, eta.approx))}
                </View>,
              )}
            </>
          )}
          <View style={{ height: h(24) }} />
        </ScrollView>
      )}
    </View>
  );
}

function TimelineTile({
  step,
  isLast,
  textColor,
  subTextColor,
}: {
  step: TimelineStep;
  isLast: boolean;
  textColor: string;
  subTextColor: string;
}) {
  let circleColor: string;
  let iconColor: string;
  switch (step.state) {
    case StepState.done:
      circleColor = AppColors.success;
      iconColor = Colors.white;
      break;
    case StepState.current:
      circleColor = AppColors.primary;
      iconColor = Colors.white;
      break;
    case StepState.pending:
      circleColor = Colors.grey300;
      iconColor = Colors.grey600;
      break;
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
      <View style={{ alignItems: 'center' }}>
        <View
          style={{
            width: w(28),
            height: w(28),
            borderRadius: w(14),
            backgroundColor: circleColor,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={step.icon} size={sp(14)} color={iconColor} />
        </View>
        {!isLast && (
          <View
            style={{
              flex: 1,
              width: 2,
              marginVertical: h(2),
              backgroundColor: step.state === StepState.done ? AppColors.success : Colors.grey300,
            }}
          />
        )}
      </View>
      <View style={{ width: w(12) }} />
      <View style={{ flex: 1, paddingBottom: h(16) }}>
        <Text
          style={{
            fontSize: sp(13),
            fontWeight: step.state === StepState.pending ? '600' : '800',
            color: step.state === StepState.pending ? subTextColor : textColor,
          }}
        >
          {step.title}
        </Text>
        <View style={{ height: h(2) }} />
        <Text style={{ fontSize: sp(11), color: subTextColor }}>{step.subtitle}</Text>
      </View>
    </View>
  );
}
