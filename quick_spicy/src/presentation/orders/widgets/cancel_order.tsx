import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { OrderModel } from '../../../data/models/order_model';
import { Text, TextInput } from '../../../ui/Text';
import { Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import type { WidgetRef } from '../../../core/state/riverpod';
import { showDialog } from '../../../ui/overlay';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { ordersViewModelProvider } from '../viewmodels/orders_viewmodel';
import { leaveCancelledOrder } from '../utils/cancelled_order_exit';

/** Asks why, cancels, and leaves the order once it is cancelled. */
export function showCancelOrderDialog(ref: WidgetRef, orderId: string, isMounted: () => boolean): void {
  let reason = '';
  void showDialog<void>({
    builder: (close) => (
      <CancelOrderDialog
        onReasonChanged={(t) => (reason = t)}
        onKeep={() => close()}
        onCancel={async () => {
          close();
          const err = await ref.read(ordersViewModelProvider.notifier).cancelOrder(orderId, { reason });
          if (!isMounted()) return;
          if (err != null) AppSnackbar.error(err);
          else leaveCancelledOrder({ orderId, message: 'Order cancelled successfully.', byCustomer: true });
        }}
      />
    ),
  });
}

/**
 * Rebuilds [builder] every second while [order]'s cancel window is open,
 * with the time left, so the CANCEL countdown ticks and the button drops out
 * the moment the minute is up. Idle once the window has closed.
 */
export function CancelWindow({ order, builder }: { order: OrderModel; builder: (leftMs: number) => React.ReactElement }) {
  const [, setTick] = useState(0);
  const orderRef = useRef(order);
  orderRef.current = order;
  useEffect(() => {
    const timer = setInterval(() => {
      setTick((n) => n + 1);
      if (orderRef.current.cancelTimeLeft === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  return builder(order.cancelTimeLeft);
}

const RED = '#DC2626';

/**
 * Cancel, with the minute it is open for: a ring that empties as the time
 * runs out and "0:45 left" under the label. Same height and pill shape as
 * the Track Live button beside it.
 */
export function CancelButton({ left, onPressed }: { left: number; onPressed: () => void }) {
  const palette = usePalette();
  const fraction = Math.max(0, Math.min(1, left / OrderModel.cancelWindow));
  const totalSeconds = Math.floor(left / 1000);
  const clock = `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;

  const size = 18;
  const stroke = 2.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <Pressable
      onPress={onPressed}
      style={{
        height: 44,
        borderRadius: 22,
        overflow: 'hidden',
        backgroundColor: palette.bg('#FEF2F2'),
        borderWidth: 1,
        borderColor: palette.line('#FCA5A5'),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={withAlpha(RED, 0.15)} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={RED}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - fraction)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={{ width: 8 }} />
      <View style={{ flexShrink: 1 }}>
        <Text numberOfLines={1} style={{ color: RED, fontSize: 12.5, fontWeight: '700', lineHeight: 12.5 * 1.25 }}>
          Cancel
        </Text>
        <Text
          numberOfLines={1}
          style={{ color: withAlpha(RED, 0.75), fontSize: 10, lineHeight: 10 * 1.3, fontWeight: '600', fontVariant: ['tabular-nums'] }}
        >
          {`${clock} left`}
        </Text>
      </View>
    </Pressable>
  );
}

/** AlertDialog('Cancel Order') with an optional reason field. */
export function CancelOrderDialog({
  onReasonChanged,
  onKeep,
  onCancel,
}: {
  onReasonChanged: (t: string) => void;
  onKeep: () => void;
  onCancel: () => void;
}) {
  const theme = useAppTheme();
  const [reason, setReason] = useState('');
  const [focused, setFocused] = useState(false);
  const labelColor = focused ? theme.colorScheme.primary : theme.hintColor;
  const floating = focused || reason.length > 0;

  return (
    <View>
      <Text style={{ fontSize: 24, fontWeight: '400', color: theme.colorScheme.onSurface }}>Cancel Order</Text>
      <View style={{ height: 16 }} />
      <Text>Are you sure you want to cancel this order?</Text>
      <View style={{ height: 12 }} />
      <View>
        <TextInput
          value={reason}
          onChangeText={(t) => {
            setReason(t);
            onReasonChanged(t);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{
            fontSize: 16,
            borderWidth: focused ? 2 : 1,
            borderColor: focused ? theme.colorScheme.primary : theme.colorScheme.outline,
            borderRadius: 4,
            paddingHorizontal: 12,
            paddingVertical: 16,
          }}
        />
        <View
          pointerEvents="none"
          style={
            floating
              ? { position: 'absolute', left: 8, top: -9, paddingHorizontal: 4, backgroundColor: theme.isDark ? '#2B2930' : '#FFFFFF' }
              : { position: 'absolute', left: 12, top: 0, bottom: 0, right: 12, justifyContent: 'center' }
          }
        >
          <Text numberOfLines={1} style={{ fontSize: floating ? 12 : 16, color: labelColor }}>
            Reason for cancellation (optional)
          </Text>
        </View>
      </View>
      <View style={{ height: 24 }} />
      {/* The theme's ElevatedButton minimumSize is (infinity, 56), so the
          OverflowBar stacks the actions, end-aligned. */}
      <View style={{ alignItems: 'flex-end' }}>
        <Pressable onPress={onKeep} style={{ height: 40, paddingHorizontal: 12, justifyContent: 'center' }}>
          <Text style={{ color: theme.colorScheme.primary, fontSize: 16, fontWeight: '600', letterSpacing: 0.5 }}>
            NO, KEEP ORDER
          </Text>
        </Pressable>
        <View style={{ height: 8 }} />
        <Pressable
          onPress={onCancel}
          style={{
            alignSelf: 'stretch',
            height: 56,
            borderRadius: 24,
            backgroundColor: Colors.redAccent,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: Colors.white, fontSize: 16, fontWeight: '600', letterSpacing: 0.5 }}>CANCEL ORDER</Text>
        </Pressable>
      </View>
    </View>
  );
}
