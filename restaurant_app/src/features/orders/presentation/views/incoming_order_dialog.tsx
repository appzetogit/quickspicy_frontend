import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, Easing, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { QuickDeliveryBadge } from '../../../../core/widgets/quick_delivery_badge';
import { AppColors } from '../../../../config/theme/app_colors';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { showDialog, showModalBottomSheet, showSnackBar, useOverlayClose } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { useListen, useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { incomingOrderHandoffProvider } from '../controllers/incoming_order_handoff';
import { ApiException } from '../../../../core/network/api_exception';
import { audioServiceProvider } from '../../../../core/services/audio_service';
import { LocalNotificationService } from '../../../../core/services/local_notification_service';
import { orderCancelledProvider } from '../../../../core/services/socket_service';
import { orderRepositoryProvider } from '../../data/order_repository';
import { OrderModel } from '../../domain/order_model';
import { liveOrdersControllerProvider } from '../controllers/live_orders_controller';
import { InvoiceScreen } from './invoice_screen';
import { RejectionReasonSheet } from '../widgets/rejection_reason_sheet';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';
import { rupees } from '../../../../core/utils/money';

// A push can arrive more than once in a burst (e.g. connectivity blip causing
// a redundant FCM deliver) — this guards against stacking duplicate dialogs
// on top of each other.
let incomingOrderDialogShowing = false;

/// Shown immediately when a `new_order` push/socket event arrives while the
/// app is in the foreground, so the restaurant can accept/reject right away
/// instead of having to notice and tap a system notification first.
export async function showIncomingOrderDialog({ orderId }: { orderId: string }): Promise<void> {
  if (incomingOrderDialogShowing) return;
  incomingOrderDialogShowing = true;
  try {
    await showDialog<void>({
      barrierDismissible: false,
      useDefaultContainer: false,
      builder: () => <IncomingOrderDialog orderId={orderId} />,
    });
  } finally {
    incomingOrderDialogShowing = false;
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// DateFormat('d MMM, h:mm a') with am/pm lower-cased.
function formatDateLabel(d: Date): string {
  const h = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${h}:${mm} ${d.getHours() < 12 ? 'am' : 'pm'}`;
}

/// Dart `Duration.inMinutes.remainder(60)` / `inSeconds.remainder(60)`, padded.
function mmss(remainingMs: number): string {
  const totalSeconds = Math.trunc(remainingMs / 1000);
  const minutes = (Math.trunc(totalSeconds / 60) % 60).toString().padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export interface IncomingOrderDialogProps {
  orderId: string;
}

export function IncomingOrderDialog({ orderId }: IncomingOrderDialogProps) {
  const ref = useProviderRef();
  const overlayClose = useOverlayClose();
  const overlayCloseRef = useRef(overlayClose);
  overlayCloseRef.current = overlayClose;
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();

  const [order, setOrder] = useState<OrderModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActingState] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [detailsExpanded, setDetailsExpanded] = useState(true);
  const [billExpanded, setBillExpanded] = useState(false);
  const [prepMinutes, setPrepMinutes] = useState(20);

  // Refs mirror the state the timers and listeners read, so they never act
  // on a stale closure.
  const orderRef = useRef<OrderModel | null>(null);
  const actingRef = useRef(false);
  const mutedRef = useRef(false);
  const mountedRef = useRef(true);
  // Rejecting triggers this dialog's own pop *and* the cache refresh that
  // pop causes to feed back through the listen below as "order gone" —
  // both fire a pop for the same decision. Guarded so the second is a no-op.
  const closedRef = useRef(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const setActing = (v: boolean) => {
    actingRef.current = v;
    setActingState(v);
  };

  // The OS notification-channel sound is not audible while this app is the one
  // in the foreground (OEMs commonly suppress a posting app's own notification
  // sound) — so this dialog rings itself. Through AudioService, which plays on
  // the alarm stream: audible with media volume down, where a plain player on
  // the media stream was not.
  const audio = () => ref.read(audioServiceProvider);

  const close = useCallback(() => {
    if (closedRef.current || !mountedRef.current) return;
    closedRef.current = true;
    if (pollRef.current) clearInterval(pollRef.current);
    // This dialog's own entry, even when something sits above it (the card's
    // reject sheet closes it from underneath).
    overlayCloseRef.current();
  }, []);

  /// Closes once the order no longer waits on this restaurant — accepted or
  /// rejected from the notification or the lock-screen card, or withdrawn.
  const closeIfSettled = useCallback(
    (o: OrderModel) => {
      if (closedRef.current || actingRef.current || !mountedRef.current) return;
      if (o.orderStatus === 'created') return;
      showSnackBar({
        message: o.isCancelled ? 'This order was cancelled.' : 'This order has already been accepted.',
        durationMs: 3000,
      });
      close();
    },
    [close],
  );

  const recheck = async () => {
    if (closedRef.current || actingRef.current) return;
    try {
      closeIfSettled(await ref.read(orderRepositoryProvider).getById(orderId));
    } catch {
      // A failed check is not news; the next one will try again.
    }
  };

  const load = async () => {
    const cached = ref.read(liveOrdersControllerProvider).value;
    const match = cached?.filter((o) => o.id === orderId || o.displayId === orderId);
    let found: OrderModel | null = match != null && match.length > 0 ? match[0] : null;

    // A push can beat the order being readable from the API by a beat
    // (replication/eventual-consistency lag) — a couple of quick retries
    // avoids dropping to the reduced fallback view for a purely timing issue.
    for (let attempt = 0; found == null && attempt < 3; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 700));
      try {
        found = await ref.read(orderRepositoryProvider).getById(orderId);
      } catch (e) {
        if (__DEV__) console.log(`IncomingOrderDialog: fetch order failed (attempt ${attempt}): ${e}`);
      }
    }
    if (!mountedRef.current) return;
    if (found == null || found.isCancelled) {
      showSnackBar({ message: 'Order is no longer available or was cancelled.', durationMs: 3000 });
      close();
      return;
    }
    // 'created' is the only status still awaiting a decision. The backend is
    // the ground truth here — if it already moved on (e.g. accepted from the
    // background overlay while this dialog was queued waiting for the app to
    // come forward), close silently instead of asking again for a decision
    // that's already been made.
    if (found.orderStatus !== 'created') {
      close();
      return;
    }
    const quotedPacking = found.pricing.packingMinutes;
    orderRef.current = found;
    setOrder(found);
    setLoading(false);
    setPrepMinutes(quotedPacking != null && quotedPacking > 0 ? Math.min(180, Math.max(1, quotedPacking)) : 20);
    // Only once the order is confirmed still pending — starting this on
    // mount rang for every stale dialog too (e.g. one raised for an
    // order already accepted via the cold-start overlay handoff), for
    // however long this fetch took to catch up and close it.
    if (!mutedRef.current) void audio().playNewOrderRing();
  };

  useEffect(() => {
    mountedRef.current = true;
    // So REJECT/ACCEPT on the lock-screen card can close this at once.
    const handoff = ref.read(incomingOrderHandoffProvider.notifier);
    handoff.registerDialog(orderId, close);
    void load();
    pollRef.current = setInterval(() => void recheck(), 5000);
    return () => {
      mountedRef.current = false;
      handoff.unregisterDialog(orderId);
      if (pollRef.current) clearInterval(pollRef.current);
      // Every exit runs through here, so nothing can leave it ringing — or leave
      // a tray notification offering to accept an order that is already decided.
      void audio().stopNewOrderRing();
      void LocalNotificationService.instance.cancelForOrder(orderId);
      const id = orderRef.current?.id;
      if (id != null && id !== orderId) {
        void LocalNotificationService.instance.cancelForOrder(id);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The live list refreshes on every order push. Only a found order is
  // judged: a brand-new order can be missing from it for a beat, and closing
  // on "not found" dismissed orders that had only just arrived.
  useListen(liveOrdersControllerProvider, (_prev, next) => {
    const match = next.value?.filter((o) => o.id === orderId || o.displayId === orderId);
    if (match != null && match.length > 0) closeIfSettled(match[0]);
  });

  // A socket cancellation, when the socket is up — no wait for the poll.
  useListen(orderCancelledProvider, (_prev, next) => {
    const data = next.value;
    if (data == null) return;
    const id = (data['orderId'] ?? data['orderMongoId'])?.toString();
    if (id !== orderId && id !== orderRef.current?.id) return;
    if (closedRef.current || !mountedRef.current) return;
    showSnackBar({ message: 'This order was cancelled.', durationMs: 3000 });
    close();
  });

  const restaurant = useWatch(restaurantProfileControllerProvider).value;

  const toggleMute = () => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMutedState(next);
    if (next) {
      void audio().stopNewOrderRing();
    } else {
      void audio().playNewOrderRing();
    }
  };

  const handleAcceptanceExpired = () => {
    if (!mountedRef.current || actingRef.current) return;
    void audio().stopNewOrderRing();
    close();
  };

  const respond = async (orderStatus: string, { packingMinutes }: { packingMinutes?: number } = {}) => {
    let reason: string | null | undefined;
    if (orderStatus === 'cancelled_by_restaurant') {
      // Tapping Reject is the answer; the ring stops while the reason is
      // picked, and comes back only if the reject is backed out of.
      void audio().stopNewOrderRing();
      reason = await RejectionReasonSheet.show();
      if (reason == null) {
        if (mountedRef.current && !mutedRef.current && !closedRef.current) void audio().playNewOrderRing();
        return;
      }
    }

    setActing(true);
    try {
      await ref
        .read(liveOrdersControllerProvider.notifier)
        .updateStatus(orderId, orderStatus, { note: reason, packingMinutes });
      // Accepted: back to the Orders home, where it now sits; the eye button
      // opens its details.
      close();
      if (orderStatus === 'confirmed') router.go('/orders');
    } catch (e) {
      if (!mountedRef.current) return;
      setActing(false);
      const message = e instanceof ApiException ? e.message : 'Failed to update order. Please try again.';
      showSnackBar({ message, backgroundColor: AppColors.error });
    }
  };

  const textPrimary = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const textSecondary = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const overlay = isDark ? Colors.white : Colors.black;

  const divider = () => (
    <View style={{ height: 1, marginVertical: 14, backgroundColor: withAlpha(overlay, 0.08) }} />
  );

  const buildActionButtons = ({ detailsOrderId, deadline }: { detailsOrderId: string; deadline: Date | null }) => {
    const surfaceVariant = isDark ? AppColors.surfaceVariantDark : AppColors.surfaceVariantLight;
    return (
      <View style={{ alignSelf: 'stretch' }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <Pressable
            disabled={acting}
            onPress={() => void respond('cancelled_by_restaurant')}
            style={{
              flex: 1,
              paddingVertical: 14,
              borderRadius: 30,
              borderWidth: 1,
              borderColor: acting ? withAlpha(textPrimary, 0.12) : AppColors.error,
              flexDirection: 'row',
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <Icon name="close" size={20} color={acting ? withAlpha(textPrimary, 0.38) : AppColors.error} />
            <View style={{ width: 8 }} />
            <Text style={{ fontWeight: '700', fontSize: 16, color: acting ? withAlpha(textPrimary, 0.38) : AppColors.error }}>
              Reject
            </Text>
          </Pressable>
          <View style={{ width: 12 }} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Pressable
              disabled={acting}
              onPress={() => void respond('confirmed')}
              style={{
                alignSelf: 'stretch',
                paddingVertical: 14,
                borderRadius: 30,
                backgroundColor: acting ? withAlpha(textPrimary, 0.12) : AppColors.primary,
                flexDirection: 'row',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              {acting ? (
                <View style={{ height: 18, width: 18, justifyContent: 'center' }}>
                  <ActivityIndicator size="small" color={Colors.white} />
                </View>
              ) : (
                <>
                  <Icon name="check_circle" size={20} color={Colors.white} />
                  <View style={{ width: 8 }} />
                  <Text style={{ fontWeight: '700', fontSize: 15, color: Colors.white }}>Accept &amp; Prepare</Text>
                </>
              )}
            </Pressable>
            {deadline != null && (
              <>
                <View style={{ height: 8 }} />
                <View style={{ paddingHorizontal: 10, paddingVertical: 4, backgroundColor: surfaceVariant, borderRadius: 12 }}>
                  <DialogAcceptanceCountdown deadline={deadline} isDark={isDark} />
                </View>
              </>
            )}
          </View>
        </View>

        <View style={{ height: 12 }} />
        <View style={{ alignItems: 'center' }}>
          <Pressable
            disabled={acting}
            onPress={() => {
              close();
              void router.push(`/order-details/${detailsOrderId}`);
            }}
            style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 }}
          >
            <Icon name="visibility_outlined" size={16} color={AppColors.primary} />
            <View style={{ width: 6 }} />
            <Text style={{ color: AppColors.primary, fontWeight: '700' }}>View full details</Text>
            <View style={{ width: 4 }} />
            <Icon name="chevron_right" size={16} color={AppColors.primary} />
          </Pressable>
        </View>
      </View>
    );
  };

  const buildFallback = () => (
    <View style={{ alignItems: 'center' }}>
      <ShakingBell size={40} />
      <View style={{ height: 12 }} />
      <Text style={{ fontWeight: '700', fontSize: 16, color: textPrimary }}>New order received</Text>
      <View style={{ height: 4 }} />
      <Text style={{ textAlign: 'center', color: textSecondary, fontSize: 12 }}>
        Couldn't load full details, but you can still respond.
      </Text>
      <View style={{ height: 16 }} />
      {buildActionButtons({ detailsOrderId: orderId, deadline: null })}
    </View>
  );

  /// The classic square-with-a-dot veg/non-veg mark, plus a label — shown for
  /// every order rather than only all-veg ones, so a non-veg order is called
  /// out just as clearly.
  const vegNonVegBadge = (isVeg: boolean) => {
    const color = isVeg ? AppColors.success : AppColors.error;
    return (
      <View
        style={{
          alignSelf: 'flex-start',
          paddingHorizontal: 10,
          paddingVertical: 5,
          backgroundColor: color,
          borderRadius: 20,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <View style={{ width: 14, height: 14, padding: 2, backgroundColor: Colors.white, borderRadius: 3 }}>
          <View style={{ flex: 1, backgroundColor: color, borderRadius: 999 }} />
        </View>
        <View style={{ width: 6 }} />
        <Text style={{ color: Colors.white, fontSize: 10, fontWeight: '800', letterSpacing: 0.3 }}>
          {isVeg ? 'VEG ONLY' : 'NON-VEG'}
        </Text>
      </View>
    );
  };

  const buildBillRow = (title: string, amount: number, key?: React.Key) => {
    const isDeduction = amount < 0;
    return (
      <View key={key} style={{ paddingVertical: 3, flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, color: textSecondary, fontSize: 13 }}>{title}</Text>
        <Text style={{ color: isDeduction ? AppColors.success : textPrimary, fontSize: 13, fontWeight: '600' }}>
          {`${isDeduction ? '-' : ''}₹${rupees(Math.abs(amount))}`}
        </Text>
      </View>
    );
  };

  const stepButton = ({ symbol, onTap }: { symbol: string; onTap: (() => void) | null }) => {
    const enabled = onTap != null;
    return (
      <Pressable
        onPress={onTap ?? undefined}
        disabled={!enabled}
        style={{
          width: 30,
          height: 30,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: withAlpha(overlay, enabled ? 0.1 : 0.04),
          borderRadius: 15,
        }}
      >
        <Text style={{ color: enabled ? AppColors.primary : textSecondary, fontWeight: '700', fontSize: 15 }}>{symbol}</Text>
      </Pressable>
    );
  };

  const iconCircle = ({ icon, onTap }: { icon: string; onTap: () => void }) => (
    <Pressable
      onPress={onTap}
      style={{
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: withAlpha(overlay, 0.08),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={18} color={withAlpha(overlay, 0.7)} />
    </Pressable>
  );

  const openInvoice = (o: OrderModel) => {
    // RN: Navigator.push(MaterialPageRoute(InvoiceScreen)) from inside a dialog
    // — a routed page would sit under this dialog, so it opens as a
    // full-height sheet above it instead.
    void showModalBottomSheet({
      isScrollControlled: true,
      borderRadius: 0,
      builder: (closeSheet) => (
        <View style={{ height: Dimensions.get('window').height }}>
          <InvoiceScreen order={o} onClose={() => closeSheet()} />
        </View>
      ),
    });
  };

  const buildOrder = (o: OrderModel) => {
    const dateLabel = formatDateLabel(o.createdAt);
    const deadline = o.acceptanceDeadlineAt;
    const totalWindowSeconds = deadline != null ? Math.trunc((deadline.getTime() - o.createdAt.getTime()) / 1000) : 0;
    // "Total Bill" must never include the delivery charge or the rider's tip —
    // order.total does, so both are stripped back out here rather than shown
    // as-is. The GST on the delivery fee is kept in (and folded into
    // `totalTax` below) since it's tax, not a delivery charge, and the
    // restaurant asked to see tax applied.
    // Also no platform fee: this read total - delivery - tip, which still
    // carried it, so the dialog and the lock-screen card disagreed.
    const billTotal = o.pricing.restaurantBill;
    // Backend keeps item GST and delivery-fee GST as two separate fields;
    // shown to the restaurant as one combined "Tax" figure.
    const totalTax = o.pricing.tax + o.pricing.deliveryFeeGst;

    return (
      <View style={{ flexShrink: 1 }}>
        {vegNonVegBadge(o.isAllVeg)}
        <View style={{ height: 12 }} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ color: textPrimary, fontSize: 20, fontWeight: '900' }}>{`#${o.displayId}`}</Text>
              <View style={{ width: 8 }} />
              <Pressable
                onPress={() => {
                  void Clipboard.setStringAsync(o.displayId);
                  showSnackBar({ message: 'Order ID copied', durationMs: 1000 });
                }}
              >
                <Icon name="copy_outlined" size={16} color={withAlpha(overlay, 0.5)} />
              </Pressable>
            </View>
            {restaurant != null && (
              <View style={{ paddingTop: 2 }}>
                <Text style={{ color: textSecondary, fontSize: 12 }} numberOfLines={1}>
                  {[restaurant.restaurantName, restaurant.area].filter((s) => s !== '').join(', ')}
                </Text>
              </View>
            )}
          </View>
          {iconCircle({ icon: 'print_outlined', onTap: () => openInvoice(o) })}
          <View style={{ width: 8 }} />
          {iconCircle({ icon: muted ? 'volume_off' : 'volume_up', onTap: toggleMute })}
        </View>
        {divider()}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, color: textPrimary, fontSize: 15, fontWeight: '700' }} numberOfLines={1}>
            {`${o.customerName}'s order`}
          </Text>
          <Text style={{ color: textSecondary, fontSize: 12 }}>{dateLabel}</Text>
        </View>
        {divider()}
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
          <Pressable
            onPress={() => setDetailsExpanded((v) => !v)}
            style={{ flexDirection: 'row', alignItems: 'center' }}
          >
            <Icon name="receipt_long" size={18} color={AppColors.primary} />
            <View style={{ width: 10 }} />
            <Text style={{ flex: 1, color: textPrimary, fontSize: 15, fontWeight: '700' }}>Details</Text>
            <Text style={{ color: textSecondary, fontSize: 12 }}>
              {`${o.items.length} item${o.items.length === 1 ? '' : 's'}`}
            </Text>
            <Icon name={detailsExpanded ? 'keyboard_arrow_up' : 'keyboard_arrow_down'} color={textSecondary} />
          </Pressable>
          {/* Shown whether or not the items are expanded: a note is what
              changes how the order is cooked. */}
          {o.note !== '' && (
            <View
              style={{
                marginTop: 10,
                marginBottom: 4,
                padding: 10,
                backgroundColor: '#FFF7E6',
                borderRadius: 10,
                borderWidth: 1,
                borderColor: '#F59E0B',
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#92400E' }}>{`Customer note: ${o.note}`}</Text>
            </View>
          )}
          {detailsExpanded && (
            <>
              <View style={{ height: 12 }} />
              {o.items.map((item, i) => (
                <View key={i} style={{ paddingBottom: 12, flexDirection: 'row', alignItems: 'flex-start' }}>
                  <View
                    style={{
                      marginTop: 6,
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      borderWidth: 1.5,
                      borderColor: item.isVeg ? AppColors.success : AppColors.error,
                    }}
                  />
                  <View style={{ width: 10 }} />
                  <View style={{ flex: 1 }}>
                    <Text>
                      <Text style={{ color: textPrimary, fontSize: 16 }}>{`${item.quantity} x `}</Text>
                      <Text
                        style={{
                          color: textPrimary,
                          fontSize: 16,
                          fontWeight: '700',
                          textDecorationLine: 'underline',
                          textDecorationStyle: 'dotted',
                          textDecorationColor: textSecondary,
                        }}
                      >
                        {item.name}
                      </Text>
                    </Text>
                    {item.variantName !== '' && (
                      <>
                        <View style={{ height: 6 }} />
                        <Text style={{ color: textSecondary, fontSize: 9, fontWeight: '700', letterSpacing: 0.4 }}>SIZE</Text>
                        <View style={{ height: 2 }} />
                        <Text style={{ color: textPrimary, fontSize: 13 }}>{item.variantName}</Text>
                      </>
                    )}
                    {item.addons.length > 0 && (
                      <>
                        <View style={{ height: 6 }} />
                        <Text style={{ color: textSecondary, fontSize: 9, fontWeight: '700', letterSpacing: 0.4 }}>ADD-ONS</Text>
                        <View style={{ height: 2 }} />
                        {item.addons.map((a, ai) => (
                          <Text key={ai} style={{ color: textPrimary, fontSize: 13 }}>{`+ ${a.name} × ${a.quantity}`}</Text>
                        ))}
                      </>
                    )}
                  </View>
                </View>
              ))}
              {o.pricing.isQuickDelivery && (
                <View style={{ paddingBottom: 8 }}>
                  <QuickDeliveryBadge large={true} />
                </View>
              )}
              {o.sendCutlery && (
                <View
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    backgroundColor: withAlpha(overlay, 0.04),
                    borderRadius: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                >
                  <View
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 13,
                      backgroundColor: AppColors.success,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name="restaurant" size={13} color={Colors.white} />
                  </View>
                  <View style={{ width: 10 }} />
                  <Text style={{ color: textPrimary, fontSize: 14, fontWeight: '600' }}>Send cutlery</Text>
                </View>
              )}
            </>
          )}
          {divider()}
          <Pressable onPress={() => setBillExpanded((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="receipt_outlined" size={18} color={AppColors.primary} />
            <View style={{ width: 10 }} />
            <Text style={{ flex: 1, color: textPrimary, fontSize: 15, fontWeight: '700' }}>Total Bill</Text>
            <Text style={{ color: textPrimary, fontSize: 16, fontWeight: '700' }}>{`₹${rupees(billTotal)}`}</Text>
            <Icon name={billExpanded ? 'keyboard_arrow_up' : 'keyboard_arrow_down'} color={textSecondary} />
          </Pressable>
          {billExpanded && (
            <>
              <View style={{ height: 8 }} />
              {o.items.map((item, i) => buildBillRow(`${item.quantity} x ${item.name}`, item.price * item.quantity, i))}
              {totalTax > 0 && buildBillRow('Tax', totalTax)}
              {o.pricing.discount > 0 &&
                buildBillRow(
                  o.pricing.couponCode !== '' ? `Discount (${o.pricing.couponCode})` : 'Discount',
                  -o.pricing.discount,
                )}
            </>
          )}
          {/* What the restaurant keeps (server's finance.netPayout), next to the bill (QA 241). */}
          <View style={{ height: 8 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="account_balance_wallet_outlined" size={18} color={Colors.green} />
            <View style={{ width: 10 }} />
            <Text style={{ flex: 1, color: textPrimary, fontSize: 15, fontWeight: '700' }}>Your earning</Text>
            <Text style={{ color: Colors.green, fontSize: 16, fontWeight: '700' }}>
              {`₹${rupees(o.finance.netPayout)}`}
            </Text>
            <View style={{ width: 24 }} />
          </View>
          <View style={{ height: 14 }} />
          <View
            style={{
              paddingHorizontal: 14,
              paddingVertical: 8,
              backgroundColor: withAlpha(overlay, 0.04),
              borderRadius: 14,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Text style={{ flex: 1, color: textPrimary, fontSize: 14 }}>Preparation time</Text>
            {stepButton({ symbol: '—', onTap: prepMinutes > 1 ? () => setPrepMinutes((m) => m - 1) : null })}
            <View style={{ width: 74 }}>
              <Text style={{ textAlign: 'center', color: textPrimary, fontSize: 15, fontWeight: '700' }}>
                {`${prepMinutes} mins`}
              </Text>
            </View>
            {stepButton({ symbol: '+', onTap: prepMinutes < 180 ? () => setPrepMinutes((m) => m + 1) : null })}
          </View>
          <View style={{ height: 18 }} />
          <AcceptButton
            deadline={deadline}
            totalSeconds={totalWindowSeconds > 0 ? totalWindowSeconds : 240}
            acting={acting}
            onPressed={() => void respond('confirmed', { packingMinutes: prepMinutes })}
            onExpired={handleAcceptanceExpired}
          />
          <View style={{ height: 14 }} />
          <View style={{ alignItems: 'center' }}>
            <Pressable
              disabled={acting}
              onPress={() => void respond('cancelled_by_restaurant')}
              style={{
                paddingHorizontal: 22,
                paddingVertical: 11,
                borderRadius: 24,
                borderWidth: 1,
                borderColor: acting ? withAlpha(textPrimary, 0.12) : AppColors.error,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <Icon name="close" size={16} color={AppColors.error} />
              <View style={{ width: 6 }} />
              <Text style={{ fontSize: 14, fontWeight: '700', color: acting ? withAlpha(textPrimary, 0.38) : AppColors.error }}>
                Reject
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  };

  return (
    <View
      style={{
        width: screenWidth - 24,
        maxHeight: Math.min(screenHeight * 0.92, screenHeight - 56),
        borderRadius: 28,
        backgroundColor: isDark ? AppColors.surfaceDark : AppColors.surfaceLight,
        overflow: 'hidden',
        elevation: 24,
        shadowColor: '#000',
        shadowOpacity: 0.3,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 8 },
      }}
    >
      <View style={{ padding: 18, flexShrink: 1 }}>
        {loading ? (
          <View style={{ height: 120, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="large" color={AppColors.primary} />
          </View>
        ) : order == null ? (
          buildFallback()
        ) : (
          buildOrder(order)
        )}
      </View>
    </View>
  );
}

/// Full-width Accept button whose fill drains from the right as the
/// acceptance window runs out — the same "time is leaving this button"
/// read as the native overlay's countdown ring, in a single control.
function AcceptButton({
  deadline,
  totalSeconds,
  onPressed,
  acting,
  onExpired,
}: {
  deadline: Date | null;
  totalSeconds: number;
  onPressed: () => void;
  acting: boolean;
  onExpired?: () => void;
}) {
  const [remaining, setRemaining] = useState(() => (deadline == null ? 0 : deadline.getTime() - Date.now()));
  const onExpiredRef = useRef(onExpired);
  onExpiredRef.current = onExpired;

  useEffect(() => {
    if (deadline == null) return;
    const t = setInterval(() => {
      const next = deadline.getTime() - Date.now();
      setRemaining(next);
      if (next < 0) {
        onExpiredRef.current?.();
        clearInterval(t);
      }
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clamped = remaining < 0 ? 0 : remaining;
  const fraction = totalSeconds <= 0 ? 0 : Math.min(1, Math.max(0, clamped / (totalSeconds * 1000)));
  const label = deadline == null ? 'Accept & Prepare' : `Accept & Prepare (${mmss(clamped)})`;

  return (
    <Pressable
      onPress={acting ? undefined : onPressed}
      style={{
        height: 54,
        alignSelf: 'stretch',
        backgroundColor: AppColors.primary,
        borderRadius: 28,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {deadline != null && (
        <View
          style={{
            position: 'absolute',
            right: 0,
            top: 0,
            bottom: 0,
            width: `${fraction * 100}%`,
            backgroundColor: withAlpha(AppColors.primaryLight, 0.55),
          }}
        />
      )}
      {acting ? (
        <View style={{ height: 20, width: 20, justifyContent: 'center' }}>
          <ActivityIndicator size="small" color={Colors.white} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="check_circle" color={Colors.white} size={20} />
          <View style={{ width: 8 }} />
          <Text style={{ color: Colors.white, fontWeight: '800', fontSize: 16 }}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

function DialogAcceptanceCountdown({ deadline, isDark }: { deadline: Date; isDark: boolean }) {
  const [remaining, setRemaining] = useState(() => deadline.getTime() - Date.now());

  useEffect(() => {
    const t = setInterval(() => {
      const next = deadline.getTime() - Date.now();
      setRemaining(next);
      if (next < 0) clearInterval(t);
    }, 1000);
    return () => clearInterval(t);
  }, [deadline]);

  if (remaining < 0) return null;
  const textPrimary = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Icon name="schedule" size={16} color={AppColors.primary} />
      <View style={{ width: 6 }} />
      <View>
        <Text style={{ color: textPrimary, fontSize: 9 }}>Accept within</Text>
        <Text style={{ color: AppColors.primary, fontWeight: '700', fontSize: 11 }}>{mmss(remaining)}</Text>
      </View>
    </View>
  );
}

export interface ShakingBellProps {
  size?: number;
  color?: string;
}

/// Degrees, as keyframes over one 1700 ms cycle: seven equal swings (weight 1
/// each), then a still beat (weight 3) so the ring has a gap rather than
/// running together.
const SWING_INPUT = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 1];
const SWING_OUTPUT = ['0deg', '-16deg', '13deg', '-10deg', '7deg', '-4deg', '2deg', '0deg', '0deg'];

/// A bell that rings while it is on screen.
///
/// Mirrors the swing on the native order card (NewOrderOverlay.startBellShake)
/// so the same event looks the same whichever alert the restaurant gets: a
/// decaying pendulum — 16 degrees down to 2 — then a beat of stillness before
/// the next ring. Even oscillation reads as a buzz, and a bell that never stops
/// moving stops being noticed.
export function ShakingBell({ size = 40, color = AppColors.primary }: ShakingBellProps) {
  const controller = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(controller, { toValue: 1, duration: 1700, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [controller]);

  const rotate = controller.interpolate({ inputRange: SWING_INPUT, outputRange: SWING_OUTPUT });
  return (
    // Bells hang from the crown, so the pivot sits at the top rather than
    // the centre — rotating about the middle looks like a wobble.
    <Animated.View style={{ transformOrigin: 'top', transform: [{ rotate }] }}>
      <Icon name="notifications_active" color={color} size={size} />
    </Animated.View>
  );
}
