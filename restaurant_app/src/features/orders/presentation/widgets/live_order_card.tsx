import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { useProviderRef } from '../../../../core/state/riverpod';
import { QuickDeliveryBadge } from '../../../../core/widgets/quick_delivery_badge';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { showModalBottomSheet, showSnackBar } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { Text } from '../../../../ui/Text';
import type { ChatScreenProps } from '../../../chat/presentation/screens/chat_screen';
import { ChatUnreadBadge, chatUnreadProvider } from '../../../chat/presentation/widgets/chat_unread_badge';
import type { OrderModel } from '../../domain/order_model';
import { liveOrdersControllerProvider } from '../controllers/live_orders_controller';
import { incomingOrderHandoffProvider } from '../controllers/incoming_order_handoff';
import { ItemsList } from '../views/order_details_screen';
import { rupees } from '../../../../core/utils/money';

/** `e.apiMessage(fallback)` (ApiErrorMessage extension in api_exception.dart). */
function apiMessage(e: unknown, fallback: string): string {
  if (e instanceof ApiException) return e.message;
  const nested = (e as { error?: unknown } | null)?.error;
  if (nested instanceof ApiException) return nested.message;
  return fallback;
}

/** DateFormat('h:mm a'). */
function hmma(d: Date): string {
  const h = d.getHours() % 12 || 12;
  return `${h}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

/** Timeline position for a status, or null when it says nothing about it. */
function _stageOf(status: string): number | null {
  switch (status) {
    case 'created':
      return -1;
    case 'confirmed':
      return 0;
    case 'preparing':
      return 1;
    case 'ready_for_pickup':
    case 'reached_pickup':
      return 2;
    case 'picked_up':
    case 'reached_drop':
      return 3;
    case 'delivered':
    case 'completed':
      return 4;
    default:
      return null;
  }
}

/** BoxShadow(blurRadius b, spreadRadius, offset) → RN shadow. */
function shadow(color: string, opacity: number, blur: number, dy: number): ViewStyle {
  return {
    shadowColor: color,
    shadowOpacity: opacity,
    shadowRadius: blur / 2,
    shadowOffset: { width: 0, height: dy },
    elevation: blur / 2,
  };
}

export interface LiveOrderCardProps {
  order: OrderModel;
}

export function LiveOrderCard({ order }: LiveOrderCardProps) {
  const theme = useAppTheme();
  const ref = useProviderRef();
  const { height: screenHeight } = useWindowDimensions();
  const [isExpanded, setIsExpanded] = useState(true);
  const [updating, setUpdating] = useState(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const isDarkMode = theme.isDark;

  /**
   * Real time a status was reached, or 'Pending' when it hasn't happened.
   *
   * A step can be passed without a time of its own — a restaurant that never
   * taps Preparing or Ready still sees the rider pick the order up. [reached]
   * marks those, so a finished step reads as done rather than "Pending".
   */
  const stepTime = (status: string, { reached = false }: { reached?: boolean } = {}): string => {
    const at = order.statusTimes[status];
    if (at != null) return hmma(at);
    return reached ? 'Done' : 'Pending';
  };

  /**
   * A rider has said yes. 'assigned' is only an offer the rider can still
   * turn down, so call and chat wait for this.
   */
  const riderAccepted = order.riderAccepted || (_stageOf(order.orderStatus) ?? -1) >= 3;

  // ---------------------------------------------------------------- header
  const buildHeader = () => {
    const timeStr = hmma(order.createdAt);
    let pillColor: string;
    let pillTextColor: string;
    let pillIcon: string;
    let pillText: string;

    // Same rule as the timeline: the rider's dispatch status can be ahead of
    // the order's own, and the badge should say where the food actually is.
    const orderStage = _stageOf(order.orderStatus) ?? -2;
    const dispatchStage = _stageOf(order.dispatchStatus) ?? -2;
    const shownStatus = dispatchStage > orderStage ? order.dispatchStatus : order.orderStatus;

    switch (shownStatus) {
      case 'created':
        pillColor = Colors.orange50;
        pillTextColor = '#EF6C00'; // orange.shade800
        pillIcon = 'timer_outlined';
        pillText = 'Awaiting acceptance';
        break;
      case 'confirmed':
        pillColor = AppColors.primarySurface;
        pillTextColor = AppColors.primary;
        pillIcon = 'check_circle';
        pillText = 'Accepted';
        break;
      case 'preparing':
        pillColor = AppColors.primarySurface;
        pillTextColor = AppColors.primary;
        pillIcon = 'soup_kitchen';
        pillText = 'Preparing Food';
        break;
      case 'ready_for_pickup':
        pillColor = Colors.green50;
        pillTextColor = Colors.green700;
        pillIcon = 'shopping_bag';
        pillText = 'Ready for Pickup';
        break;
      case 'reached_pickup':
      case 'picked_up':
      case 'reached_drop':
        pillColor = Colors.blue50;
        pillTextColor = Colors.blue700;
        pillIcon = 'two_wheeler';
        pillText = 'Picked Up';
        break;
      default:
        pillColor = Colors.grey100;
        pillTextColor = Colors.grey700;
        pillIcon = 'info';
        pillText = shownStatus;
    }

    const sinceRow = (text: string) => (
      <View style={{ paddingTop: 6, alignItems: 'flex-end' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Icon name="access_time" size={12} color={pillTextColor} />
          <View style={{ width: 4 }} />
          <Text style={{ color: pillTextColor, fontSize: 10, fontWeight: 'bold' }}>{text}</Text>
        </View>
      </View>
    );

    return (
      <View style={{ paddingLeft: 12, paddingTop: 12, paddingRight: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text
                numberOfLines={1}
                style={{ flexShrink: 1, fontWeight: '900', fontSize: 14, color: isDarkMode ? Colors.white : Colors.black87 }}
              >
                {`#${order.displayId}`}
              </Text>
              {order.pricing.isQuickDelivery ? (
                <>
                  <View style={{ width: 6 }} />
                  <QuickDeliveryBadge />
                </>
              ) : null}
            </View>
            <View style={{ height: 4 }} />
            <Text style={{ color: Colors.grey, fontSize: 12, fontWeight: '500' }}>
              {`${timeStr}  •  ${order.items.length} items`}
            </Text>
          </View>
          <View
            style={{
              paddingHorizontal: 10,
              paddingVertical: 4,
              backgroundColor: pillColor,
              borderRadius: 20,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Icon name={pillIcon} color={pillTextColor} size={14} />
            <View style={{ width: 6 }} />
            <Text style={{ color: pillTextColor, fontWeight: 'bold', fontSize: 11 }}>{pillText}</Text>
          </View>
          <View style={{ width: 8 }} />
          <Pressable onPress={() => setIsExpanded((v) => !v)}>
            <View style={{ padding: 4, backgroundColor: Colors.grey100, borderRadius: 999 }}>
              <Icon name={isExpanded ? 'keyboard_arrow_up' : 'keyboard_arrow_down'} color={Colors.grey700} size={18} />
            </View>
          </Pressable>
        </View>
        {order.orderStatus === 'preparing' || order.orderStatus === 'ready_for_pickup'
          ? sinceRow(`${order.orderStatus === 'preparing' ? 'Preparing' : 'Ready'} since ${stepTime(order.orderStatus)}`)
          : null}
        {order.dispatchStatus === 'picked_up' || order.dispatchStatus === 'reached_drop'
          ? sinceRow(`Picked up at ${stepTime('picked_up')}`)
          : null}
      </View>
    );
  };

  // -------------------------------------------------------------- timeline
  const buildTimeline = () => {
    // The order's own status and the rider's dispatch status move separately,
    // and this used to read one for some steps and the other for the rest: an
    // order whose orderStatus was `picked_up` matched no branch and sat on
    // "Accepted" beside a "Picked Up" badge. Whichever is further along wins.
    const currentStep = [_stageOf(order.orderStatus), _stageOf(order.dispatchStatus)]
      .filter((s): s is number => s != null)
      .reduce((a, b) => (b > a ? b : a), 0);
    const isAwaiting = order.orderStatus === 'created';

    return (
      <View style={{ paddingHorizontal: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <TimelineStep
          title="Accepted"
          time={stepTime('confirmed', { reached: currentStep >= 0 })}
          icon="check"
          isActive={!isAwaiting && currentStep >= 0}
          isCurrent={!isAwaiting && currentStep === 0}
          color={Colors.green}
        />
        <TimelineLine isActive={currentStep >= 1} />
        <TimelineStep
          title="Preparing"
          time={stepTime('preparing', { reached: currentStep >= 1 })}
          icon="soup_kitchen"
          isActive={currentStep >= 1}
          isCurrent={currentStep === 1}
          color={AppColors.primary}
        />
        <TimelineLine isActive={currentStep >= 2} />
        <TimelineStep
          title="Ready"
          time={stepTime('ready_for_pickup', { reached: currentStep >= 2 })}
          icon="shopping_bag"
          isActive={currentStep >= 2}
          isCurrent={currentStep === 2}
          color={Colors.green}
        />
        <TimelineLine isActive={currentStep >= 3} />
        <TimelineStep
          title="Picked Up"
          time={stepTime('picked_up', { reached: currentStep >= 3 })}
          icon="two_wheeler"
          isActive={currentStep >= 3}
          isCurrent={currentStep === 3}
          color={Colors.blue}
        />
        <TimelineLine isActive={currentStep >= 4} />
        <TimelineStep
          title="Delivered"
          time={stepTime('delivered', { reached: currentStep >= 4 })}
          icon="check_circle_outline"
          isActive={currentStep >= 4}
          isCurrent={currentStep === 4}
          color={Colors.grey700} // Typically green when done, grey otherwise
        />
      </View>
    );
  };

  // ------------------------------------------------------------ map banner
  const mapDivider = (
    <View style={{ flex: 1, paddingHorizontal: 8 }}>
      {/* Dashed in real map */}
      <View style={{ height: 2, backgroundColor: Colors.blue }} />
    </View>
  );
  const buildMapBanner = () => (
    <View
      style={{
        marginHorizontal: 12,
        marginVertical: 8,
        height: 50,
        backgroundColor: Colors.grey100,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: Colors.grey300,
        overflow: 'hidden',
      }}
    >
      {/* RN: assets/images/map_placeholder.png is not shipped (not in the Flutter
          assets either), so the plain grey background is what shows. */}
      {/* Simulated map path and icons */}
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' }}>
        <Icon name="store" color={AppColors.primary} size={20} />
        {mapDivider}
        <View style={{ padding: 4, backgroundColor: Colors.white, borderRadius: 999 }}>
          <Icon name="two_wheeler" color={Colors.blue} size={18} />
        </View>
        {mapDivider}
        <Icon name="location_on" color={Colors.red700} size={20} />
      </View>
      <View
        style={{
          position: 'absolute',
          right: 8,
          top: 8,
          paddingHorizontal: 8,
          paddingVertical: 4,
          backgroundColor: Colors.white,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: '#A5D6A7', // green.shade200
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <Icon name="circle" size={8} color={Colors.green} />
        <View style={{ width: 4 }} />
        <Text style={{ fontSize: 10, fontWeight: 'bold', color: Colors.black87 }}>Live Tracking</Text>
      </View>
    </View>
  );

  // ------------------------------------------------------------ order sheet
  /**
   * The whole order: every item with size and notes, the customer's note
   * and the bill total.
   */
  const showOrderSheet = () => {
    void showModalBottomSheet<void>({
      isScrollControlled: true,
      borderRadius: 20,
      builder: (close) => (
        <View style={{ maxHeight: screenHeight * 0.8 }}>
          <ScrollView contentContainerStyle={{ paddingLeft: 20, paddingTop: 20, paddingRight: 20, paddingBottom: 16 }}>
            <Text style={{ fontSize: 18, fontWeight: 'bold' }}>{`Order #${order.displayId}`}</Text>
            <View style={{ height: 16 }} />
            <ItemsList order={order} />
            {order.note.length > 0 ? (
              <>
                <SheetDivider color={theme.dividerColor} />
                <Text style={{ fontSize: 14, fontStyle: 'italic' }}>{`Customer note: ${order.note}`}</Text>
              </>
            ) : null}
            <SheetDivider color={theme.dividerColor} />
            <View style={{ flexDirection: 'row' }}>
              <Text style={{ flex: 1, fontWeight: 'bold' }}>Total</Text>
              <Text style={{ fontWeight: 'bold' }}>{`₹${rupees(order.pricing.restaurantBill)}`}</Text>
            </View>
            <View style={{ height: 16 }} />
            <Pressable
              onPress={() => {
                close();
                void router.push(`/order-details/${order.id}`);
              }}
              style={({ pressed }) => ({
                minHeight: 56,
                borderRadius: 30,
                borderWidth: 2,
                borderColor: AppColors.primary,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? withAlpha(AppColors.primary, 0.1) : 'transparent',
              })}
            >
              <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: 0.5, color: AppColors.primary }}>
                Open full order
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      ),
    });
  };

  const dial = async (phone: string) => {
    const digits = phone.replace(/[^0-9]/g, '').replace(/^(91)?(?=\d{10}$)/, '');
    try {
      // RN: Linking tel: opens the dialer (Android ACTION_DIAL).
      await Linking.openURL(`tel:+91${digits}`);
    } catch {
      if (mounted.current) {
        showSnackBar({ message: `Could not open the dialer. Call ${phone}` });
      }
    }
  };

  /** Chat about this order: with the rider once one has accepted, or support. */
  const pushChat = (props: ChatScreenProps) => {
    const orderId = order.id;
    void router
      .push('/chat', props)
      // Back from the chat: what was read no longer counts.
      .then(() => ref.invalidate(chatUnreadProvider(orderId)));
  };
  const supportChat: ChatScreenProps = { peerRole: 'ADMIN', orderId: order.id, title: 'Support', subtitle: `Order #${order.displayId}` };
  const openChat = () => {
    if (order.riderId === '') return pushChat(supportChat);
    const riderChat: ChatScreenProps = {
      peerRole: 'DELIVERY_PARTNER',
      peerId: order.riderId,
      orderId: order.id,
      title: order.riderName || 'Delivery partner',
      subtitle: `Order #${order.displayId}`,
    };
    void showModalBottomSheet<void>({
      borderRadius: 20,
      builder: (close) => (
        <View style={{ padding: 20 }}>
          <Text style={{ fontSize: 18, fontWeight: 'bold' }}>Chat with</Text>
          <View style={{ height: 12 }} />
          {[
            { icon: 'delivery_dining', label: riderChat.title, sub: 'Delivery partner', props: riderChat },
            { icon: 'support_agent', label: 'Support', sub: 'QuickSpicy team', props: supportChat },
          ].map((o) => (
            <Pressable
              key={o.sub}
              onPress={() => {
                close();
                pushChat(o.props);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14 }}
            >
              <Icon name={o.icon} color={AppColors.primary} size={24} />
              <View style={{ width: 14 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '600' }}>{o.label}</Text>
                <Text style={{ fontSize: 13, color: Colors.grey }}>{o.sub}</Text>
              </View>
              <Icon name="chevron_right" color={Colors.grey} size={22} />
            </Pressable>
          ))}
        </View>
      ),
    });
  };

  // ------------------------------------------------------------- info grid
  const buildInfoGrid = () => {
    const ink = isDarkMode ? Colors.white : Colors.black87;
    const label = { fontSize: 11, color: Colors.grey600 };
    const shown = 4;

    const row = (icon: string, title: string, value: React.ReactNode) => (
      <View style={{ paddingTop: 8, flexDirection: 'row', alignItems: 'flex-start' }}>
        <Icon name={icon} size={14} color={Colors.grey600} />
        <View style={{ width: 8 }} />
        <View style={{ width: 96 }}>
          <Text style={label}>{title}</Text>
        </View>
        <View style={{ flex: 1 }}>{value}</View>
      </View>
    );

    return (
      <View style={{ paddingLeft: 12, paddingRight: 12, paddingBottom: 12 }}>
        {/* What to cook, on the card itself; tap for the full order. */}
        <Pressable onPress={showOrderSheet} style={{ borderRadius: 12 }}>
          <View
            style={{
              padding: 10,
              backgroundColor: withAlpha(AppColors.primary, 0.06),
              borderRadius: 12,
              borderWidth: 1,
              borderColor: AppColors.primaryBorder,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[label, { flex: 1 }]}>
                {`Items to prepare (${order.items.reduce((n, i) => n + i.quantity, 0)})`}
              </Text>
              <Text style={{ fontSize: 11, fontWeight: '600', color: AppColors.primary }}>View details</Text>
              <Icon name="chevron_right" size={14} color={AppColors.primary} />
            </View>
            {order.items.slice(0, shown).map((item, idx) => (
              <View key={idx} style={{ paddingTop: 6 }}>
                <Text style={{ fontSize: 14, fontWeight: 'bold', color: ink }}>
                  <Text style={{ fontSize: 14, fontWeight: 'bold', color: AppColors.primary }}>{`${item.quantity} x  `}</Text>
                  {item.name}
                  {item.variantName.length > 0 ? (
                    <Text style={{ fontSize: 12, fontWeight: '500', color: Colors.grey600 }}>{`  (${item.variantName})`}</Text>
                  ) : null}
                </Text>
                {item.addons.length > 0 ? (
                  <Text style={{ fontSize: 11, fontWeight: '500', color: Colors.grey600, paddingTop: 2 }}>{`+ ${item.addonsLabel}`}</Text>
                ) : null}
              </View>
            ))}
            {order.items.length > shown ? (
              <View style={{ paddingTop: 6 }}>
                <Text style={{ fontSize: 12, color: AppColors.primary }}>{`+ ${order.items.length - shown} more`}</Text>
              </View>
            ) : null}
            {/* The customer's note, where the kitchen reads the items. */}
            {order.note.length > 0 ? (
              <View
                style={{
                  alignSelf: 'stretch',
                  marginTop: 10,
                  marginBottom: 4,
                  padding: 10,
                  backgroundColor: '#FFF7E6',
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: '#F59E0B',
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#92400E' }}>{`Customer note: ${order.note}`}</Text>
              </View>
            ) : null}
          </View>
        </Pressable>
        {row(
          'person_outline',
          'Customer',
          <Text style={{ fontWeight: 'bold', fontSize: 13, color: ink }}>{order.customerName}</Text>,
        )}
        {row(
          'two_wheeler',
          'Delivery partner',
          order.hasRider ? (
            <View style={{ alignItems: 'flex-start' }}>
              <Text style={{ fontWeight: 'bold', fontSize: 13, color: ink }}>
                {order.riderName}
                {order.riderRating != null ? (
                  <Text style={{ fontSize: 11, fontWeight: 'bold', color: AppColors.primary }}>
                    {`  ★ ${order.riderRating.toFixed(1)}`}
                  </Text>
                ) : null}
              </Text>
              {order.riderPhone.length > 0 ? (
                <Pressable onPress={() => void dial(order.riderPhone)}>
                  <View style={{ paddingVertical: 4, flexDirection: 'row', alignItems: 'center' }}>
                    <Icon name="phone" size={13} color={AppColors.primary} />
                    <View style={{ width: 4 }} />
                    <Text style={{ color: AppColors.primary, fontSize: 13, fontWeight: '600' }}>{`+91 ${order.riderPhone}`}</Text>
                  </View>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <Text style={{ fontSize: 12, fontStyle: 'italic', color: Colors.grey }}>
              {riderAccepted ? 'Partner assigned' : 'Assigning delivery partner…'}
            </Text>
          ),
        )}
        {row(
          'access_time',
          'ETA',
          <Text style={{ fontWeight: 'bold', fontSize: 13, color: ink }}>
            {[
              // Same server ETA as every other screen (order.etaLabel), QA 134.
              order.etaLabel ?? '—',
              ...(order.distanceKm != null ? [`${order.distanceKm.toFixed(1)} km`] : []),
            ].join('  ·  ')}
          </Text>,
        )}
      </View>
    );
  };

  // ------------------------------------------------------- next step button
  /** The kitchen's one step left on the card: Ready for Pickup. */
  const buildNextStepButton = () => {
    const isNew = order.orderStatus === 'created';
    const [stepLabel, next] =
      order.orderStatus === 'confirmed' || order.orderStatus === 'preparing'
        ? ['Ready for Pickup', 'ready_for_pickup']
        : isNew
          ? ['Accept or Reject', 'created']
          : ['', ''];
    if (next.length === 0) return null;
    return (
      <View style={{ paddingHorizontal: 12 }}>
        <Pressable
          disabled={updating}
          onPress={async () => {
            if (isNew) {
              // The new-order dialog, with its timer and both answers.
              void ref.read(incomingOrderHandoffProvider.notifier).showById(order.id);
              return;
            }
            setUpdating(true);
            try {
              await ref.read(liveOrdersControllerProvider.notifier).updateStatus(order.id, next);
            } catch (e) {
              if (mounted.current) {
                showSnackBar({
                  message: apiMessage(e, 'Failed to update order. Please try again.'),
                  backgroundColor: AppColors.error,
                });
              }
            } finally {
              if (mounted.current) setUpdating(false);
            }
          }}
          style={({ pressed }) => ({
            height: 42,
            borderRadius: 30,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: updating
              ? withAlpha(theme.colorScheme.onSurface, 0.12)
              : pressed
                ? withAlpha(AppColors.primary, 0.85)
                : AppColors.primary,
          })}
        >
          {updating ? (
            <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="small" color={Colors.white} />
            </View>
          ) : (
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: Colors.white }}>{stepLabel}</Text>
          )}
        </Pressable>
      </View>
    );
  };

  const actionButton = (icon: string, onPressed: (() => void) | null) => {
    const enabled = onPressed != null;
    return (
      <Pressable
        disabled={!enabled}
        onPress={onPressed ?? undefined}
        style={({ pressed }) => ({
          flex: 1,
          minHeight: 42,
          paddingVertical: 8,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: enabled ? AppColors.primaryBorder : withAlpha(theme.colorScheme.onSurface, 0.12),
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? withAlpha(AppColors.primary, 0.1) : 'transparent',
        })}
      >
        <Icon name={icon} size={18} color={enabled ? AppColors.primary : withAlpha(theme.colorScheme.onSurface, 0.38)} />
      </Pressable>
    );
  };

  const buildActionButtons = () => {
    const phone = order.riderPhone;
    return (
      <View style={{ paddingLeft: 12, paddingRight: 12, paddingBottom: 12, flexDirection: 'row' }}>
        {/* Call reaches the rider, once one has accepted. */}
        {riderAccepted && phone.length > 0 ? (
          <>
            {actionButton('phone_outlined', () => void dial(phone))}
            <View style={{ width: 8 }} />
          </>
        ) : null}
        <View style={{ flex: 1 }}>
          <ChatUnreadBadge
            orderId={order.id}
            child={<View style={{ flexDirection: 'row' }}>{actionButton('chat_bubble_outline', openChat)}</View>}
          />
        </View>
        <View style={{ width: 8 }} />
        {/* Chat with the rider on this order, once one is assigned; the server
            allows it only after they accept. Restaurants never chat with the
            customer. */}
        {actionButton(
          'delivery_dining_outlined',
          order.hasRider
            ? () => {
                const props: ChatScreenProps = {
                  peerRole: 'DELIVERY_PARTNER',
                  orderId: order.id,
                  title: order.riderName,
                  subtitle: order.displayId.length > 0 ? `Order #${order.displayId}` : null,
                };
                void router.push('/chat', props);
              }
            : null,
        )}
        <View style={{ width: 8 }} />
        {actionButton('visibility_outlined', () => void router.push(`/order-details/${order.id}`))}
      </View>
    );
  };

  return (
    <View
      style={{
        marginBottom: 16,
        backgroundColor: isDarkMode ? AppColors.surfaceDark : Colors.white,
        borderRadius: 16,
        ...(isDarkMode ? shadow(Colors.black, 0.3, 10, 4) : shadow(Colors.grey, 0.1, 10, 4)),
      }}
    >
      {buildHeader()}
      {isExpanded ? (
        <>
          <View style={{ height: 10 }} />
          {buildTimeline()}
          <View style={{ height: 10 }} />
          {order.dispatchStatus === 'picked_up' || order.dispatchStatus === 'reached_drop' ? buildMapBanner() : null}
          {buildInfoGrid()}
          {buildNextStepButton()}
          <View style={{ height: 10 }} />
          {buildActionButtons()}
        </>
      ) : (
        <View style={{ height: 10 }} />
      )}
    </View>
  );
}

function SheetDivider({ color }: { color: string }) {
  // Divider(height: 20)
  return <View style={{ height: 1, marginVertical: 9.5, backgroundColor: color }} />;
}

function TimelineStep({
  title,
  time,
  icon,
  isActive,
  isCurrent,
  color,
}: {
  title: string;
  time: string;
  icon: string;
  isActive: boolean;
  isCurrent: boolean;
  color: string;
  isFirst?: boolean;
  isLast?: boolean;
}) {
  return (
    <View style={{ alignItems: 'center' }}>
      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: 13,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isActive ? color : Colors.grey200,
          ...(isCurrent ? shadow(color, 0.4, 8, 0) : null),
        }}
      >
        <Icon name={icon} size={14} color={isActive ? Colors.white : Colors.grey500} />
      </View>
      <View style={{ height: 4 }} />
      <Text
        style={{
          fontSize: 10,
          fontWeight: isCurrent ? 'bold' : 'normal',
          color: isActive ? Colors.black87 : Colors.grey600,
        }}
      >
        {title}
      </Text>
      <View style={{ height: 2 }} />
      <Text
        style={{
          fontSize: 9,
          color: isActive ? (isCurrent ? color : Colors.grey600) : Colors.grey400,
          fontWeight: isCurrent ? 'bold' : 'normal',
        }}
      >
        {time}
      </Text>
    </View>
  );
}

function TimelineLine({ isActive }: { isActive: boolean }) {
  return (
    <View
      style={{
        flex: 1,
        marginTop: 12, // Align with center of 26px circle
        height: 2,
        backgroundColor: isActive ? Colors.green : Colors.grey300,
      }}
    />
  );
}
