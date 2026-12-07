import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { showModalBottomSheet, showSnackBar, useOverlayClose } from '../../../../ui/overlay';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useProviderRef } from '../../../../core/state/riverpod';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import type { DeliveryOrder } from '../../data/models/delivery_order';
import { ordersRepositoryProvider } from '../../data/orders_repository';
import { rupees } from '../../../../core/utils/money';

type Json = Record<string, any>;

const LIVE_PHASES = ['en_route_to_pickup', 'at_pickup', 'en_route_to_delivery', 'at_drop'];
const AFTER_PICKUP_PHASES = ['en_route_to_delivery', 'at_drop'];

/**
 * Low-emphasis trip links under the main action: "Running late" on any live
 * order and, for cash orders after pickup, "Give change to wallet" with the
 * status of the request already made.
 */
export function TripExtraActions({ order, disabled }: { order: DeliveryOrder; disabled?: boolean }) {
  const ref = useProviderRef();
  const opening = useRef(false);
  const [credit, setCredit] = useState<Json | null>(null);
  const live = LIVE_PHASES.includes(order.currentPhase);
  const canGiveChange = order.isCashOnDelivery && AFTER_PICKUP_PHASES.includes(order.currentPhase);

  useEffect(() => {
    setCredit(null);
    if (!canGiveChange) return;
    let current = true;
    const load = () =>
      void ref
        .read(ordersRepositoryProvider)
        .getChangeOwed(order.id)
        .then((result) => result.when({ success: (c) => current && setCredit(c), failure: () => {} }));
    load();
    // Ops review it while the rider is still at the door: keep the status live.
    const timer = setInterval(load, 20000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [ref, order.id, canGiveChange]);

  /** One sheet at a time, however fast the link is tapped. */
  const open = async <T,>(builder: () => React.ReactNode): Promise<T | undefined> => {
    if (opening.current) return undefined;
    opening.current = true;
    try {
      return await showModalBottomSheet<T>({ isScrollControlled: true, backgroundColor: Colors.transparent, builder });
    } finally {
      opening.current = false;
    }
  };

  const runningLate = async () => {
    const message = await open<string>(() => <RunningLateSheet order={order} />);
    if (typeof message === 'string') showSnackBar({ message });
  };

  const giveChange = async () => {
    const saved = await open<Json>(() => <ChangeOwedSheet order={order} previous={credit} />);
    if (saved != null) {
      setCredit(saved);
      showSnackBar({
        message: `Change ${rupees(Number(saved['amount'] ?? 0))} sent for review — it reaches the customer's wallet once ops approve`,
      });
    }
  };

  if (!live && !canGiveChange) return null;
  const status = credit != null ? String(credit['status'] ?? '') : null;

  return (
    <View style={{ paddingTop: h(14), alignItems: 'center' }}>
      {canGiveChange && credit != null ? <ChangeOwedStatus credit={credit} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: w(8) }}>
        {live ? (
          <ExtraLink icon="schedule_rounded" label="Running late" disabled={disabled} onPress={runningLate} />
        ) : null}
        {/* One request per order: once decided, the server refuses another. */}
        {canGiveChange && (status == null || status === '' || status === 'pending') ? (
          <ExtraLink
            icon="account_balance_wallet_outlined"
            label={status === 'pending' ? 'Edit change request' : 'Give change to wallet'}
            disabled={disabled}
            onPress={giveChange}
          />
        ) : null}
      </View>
    </View>
  );
}

function ExtraLink({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: string;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingHorizontal: 12 }}
    >
      <Icon name={icon} color={Colors.grey600} size={sp(16)} />
      <View style={{ width: 6 }} />
      <Text
        style={{
          fontSize: sp(12),
          fontWeight: '600',
          color: Colors.grey600,
          textDecorationLine: 'underline',
          textDecorationColor: Colors.grey400,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function ChangeOwedStatus({ credit }: { credit: Json }) {
  const status = String(credit['status'] ?? 'pending');
  const color =
    status === 'approved' ? AppColors.success : status === 'rejected' ? AppColors.error : AppColors.primaryDark;
  const label =
    status === 'approved'
      ? 'Credited to customer wallet'
      : status === 'rejected'
        ? 'Rejected by ops'
        : 'Sent — awaiting ops review';
  const reason = status === 'rejected' && credit['rejectReason'] ? ` · ${credit['rejectReason']}` : '';
  const icon = status === 'approved' ? 'check_circle' : status === 'rejected' ? 'cancel' : 'hourglass_top';
  return (
    <View
      style={{
        marginBottom: h(6),
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: r(12),
        backgroundColor: withAlpha(color, 0.1),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Icon name={icon} color={color} size={sp(16)} />
      <View style={{ width: 6 }} />
      <Text style={{ flexShrink: 1, fontSize: sp(12), fontWeight: '600', color, textAlign: 'center' }}>
        {`Change ${rupees(Number(credit['amount'] ?? 0))}: ${label}${reason}`}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------

const LATE_REASONS: { value: string; label: string }[] = [
  { value: 'traffic', label: 'Traffic' },
  { value: 'rain', label: 'Rain' },
  { value: 'restaurant_delay', label: 'Restaurant delay' },
  { value: 'other', label: 'Other' },
];
const LATE_MINUTES = [5, 10, 15, 20, 30];

/** Pops the server's message once the customer has been told. */
function RunningLateSheet({ order }: { order: DeliveryOrder }) {
  const ref = useProviderRef();
  const c = useAppPalette();
  const [reason, setReason] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const submit = async () => {
    const n = note.trim();
    if (reason == null || minutes == null) return 'Pick a reason and how late you will be';
    if (reason === 'other' && n.length === 0) return 'Tell us what happened';
    const result = await ref
      .read(ordersRepositoryProvider)
      .runningLate(order.id, { reason, extraMinutes: minutes, ...(n.length > 0 ? { note: n } : {}) });
    return result.when<SubmitOutcome>({
      success: (d) => ({ value: String(d['message'] ?? 'Customer informed') }),
      failure: (e) => e.message,
    });
  };
  return (
    <SheetFrame title="Running late" subtitle="The customer gets a new ETA." submitLabel="Inform customer" submit={submit}>
      <Chips options={LATE_REASONS} selected={reason} onSelect={setReason} />
      <View style={{ height: h(14) }} />
      <Text style={{ fontSize: sp(13), fontWeight: '700', color: c.textPrimary }}>Extra minutes</Text>
      <View style={{ height: h(8) }} />
      <Chips
        options={LATE_MINUTES.map((m) => ({ value: m, label: `${m} min` }))}
        selected={minutes}
        onSelect={setMinutes}
      />
      <View style={{ height: h(14) }} />
      <Field
        value={note}
        onChangeText={setNote}
        placeholder={reason === 'other' ? 'What happened? (required)' : 'Note (optional)'}
        maxLength={200}
      />
    </SheetFrame>
  );
}

/**
 * Spec rules for a change-to-wallet request, checked before sending. Returns
 * the problem, or null when the figures are fine.
 */
export function changeOwedError(amount: number, cashCollected: number, cashToCollect: number): string | null {
  if (!Number.isFinite(cashCollected) || cashCollected <= 0) return 'Enter the cash you collected';
  if (!Number.isFinite(amount) || amount <= 0) return 'Enter the change amount';
  if (amount > 500) return 'Change can be at most ₹500';
  if (amount > cashCollected) return 'Change cannot be more than the cash collected';
  if (cashCollected - amount < cashToCollect) return `Cash kept must cover the order (${rupees(cashToCollect)})`;
  return null;
}

/** Pops the saved request. */
function ChangeOwedSheet({ order, previous }: { order: DeliveryOrder; previous: Json | null }) {
  const ref = useProviderRef();
  const pending = previous?.['status'] === 'pending';
  const [cash, setCash] = useState(pending ? String(previous?.['cashCollected'] ?? '') : '');
  const [amount, setAmount] = useState(pending ? String(previous?.['amount'] ?? '') : '');
  const [note, setNote] = useState(pending ? String(previous?.['riderNote'] ?? '') : '');
  // Once collected the order's own due drops to 0; the request still has to
  // cover what the customer owed.
  const due = Number(previous?.['orderCashDue'] ?? order.cashToCollect);

  const submit = async () => {
    const a = Number(amount);
    const c = Number(cash);
    const problem = changeOwedError(a, c, due);
    if (problem != null) return problem;
    const n = note.trim();
    const result = await ref
      .read(ordersRepositoryProvider)
      .submitChangeOwed(order.id, { amount: a, cashCollected: c, ...(n.length > 0 ? { note: n } : {}) });
    return result.when<SubmitOutcome>({ success: (d) => ({ value: d }), failure: (e) => e.message });
  };

  return (
    <SheetFrame
      title="Give change to wallet"
      subtitle={`No change to hand back? Ops will verify and credit the customer's wallet. Order due ${rupees(due)}.`}
      submitLabel="Send for review"
      submit={submit}
      resetKey={`${cash}|${amount}`}
    >
      <Field value={cash} onChangeText={setCash} placeholder="Cash collected (₹)" keyboardType="decimal-pad" />
      <View style={{ height: h(10) }} />
      <Field value={amount} onChangeText={setAmount} placeholder="Change amount (₹, max 500)" keyboardType="decimal-pad" />
      <View style={{ height: h(10) }} />
      <Field value={note} onChangeText={setNote} placeholder="Note (optional)" maxLength={200} />
    </SheetFrame>
  );
}

/** A validation/server message, or the value the sheet pops with. */
type SubmitOutcome = string | { value: unknown };

function SheetFrame({
  title,
  subtitle,
  submitLabel,
  submit,
  children,
  resetKey,
}: {
  title: string;
  subtitle: string;
  submitLabel: string;
  submit: () => Promise<SubmitOutcome>;
  children: React.ReactNode;
  /** The inputs; a change clears the previous error so it never sits next to corrected values. */
  resetKey?: string;
}) {
  const pop = useOverlayClose();
  const insets = useSafeAreaInsets();
  const c = useAppPalette();
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [resetKey]);

  const onSubmit = async () => {
    if (submitting) return;
    Keyboard.dismiss();
    setSubmitting(true);
    setError(null);
    const outcome = await submit();
    if (!mounted.current) return;
    if (typeof outcome === 'string') {
      setError(outcome);
      setSubmitting(false);
    } else {
      pop(outcome.value);
    }
  };

  return (
    <View style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View style={{ margin: w(12), backgroundColor: c.background, borderRadius: r(28), overflow: 'hidden' }}>
        <ScrollView contentContainerStyle={{ padding: r(20) }} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: sp(18), fontWeight: '900', color: c.textPrimary }}>{title}</Text>
          <View style={{ height: h(6) }} />
          <Text style={{ fontSize: sp(13), color: c.textSecondary, lineHeight: sp(13) * 1.4 }}>{subtitle}</Text>
          <View style={{ height: h(16) }} />
          {children}
          {error != null ? (
            <View style={{ marginTop: h(10), padding: r(12), backgroundColor: AppColors.errorBg, borderRadius: r(12) }}>
              <Text style={{ fontSize: sp(12), fontWeight: '600', color: AppColors.errorText }}>{error}</Text>
            </View>
          ) : null}
          <View style={{ height: h(16) }} />
          <Pressable
            disabled={submitting}
            onPress={() => void onSubmit()}
            style={{
              width: '100%',
              height: h(52),
              borderRadius: r(16),
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: submitting ? withAlpha(AppColors.primaryDark, 0.6) : AppColors.primaryDark,
            }}
          >
            {submitting ? (
              <ActivityIndicator size={r(22)} color={AppColors.onPrimary} />
            ) : (
              <Text style={{ fontSize: sp(15), fontWeight: '800', color: AppColors.onPrimary }}>{submitLabel}</Text>
            )}
          </Pressable>
          <View style={{ alignItems: 'center', marginTop: h(4) }}>
            <Pressable
              disabled={submitting}
              onPress={() => pop(undefined)}
              style={{ paddingHorizontal: 12, paddingVertical: 10, opacity: submitting ? 0.38 : 1 }}
            >
              <Text style={{ fontSize: sp(13), fontWeight: '600', color: c.textSecondary }}>Cancel</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

function Chips<T extends string | number>({
  options,
  selected,
  onSelect,
}: {
  options: { value: T; label: string }[];
  selected: T | null;
  onSelect: (v: T) => void;
}) {
  const c = useAppPalette();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: w(8), rowGap: h(8) }}>
      {options.map(({ value, label }) => {
        const on = selected === value;
        return (
          <Pressable
            key={String(value)}
            onPress={() => onSelect(value)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: r(20),
              borderWidth: 1,
              borderColor: on ? AppColors.primaryDark : Colors.grey300,
              backgroundColor: on ? AppColors.primaryLight : 'transparent',
            }}
          >
            <Text style={{ fontSize: sp(12), fontWeight: '600', color: on ? AppColors.primaryDark : c.textPrimary }}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Field(props: React.ComponentProps<typeof TextInput>) {
  const c = useAppPalette();
  return (
    <TextInput
      placeholderTextColor={Colors.grey400}
      {...props}
      style={{
        paddingHorizontal: 16,
        paddingVertical: 12,
        fontSize: 14,
        color: c.textPrimary,
        backgroundColor: c.surfaceVariant,
        borderRadius: r(12),
        borderWidth: 1,
        borderColor: Colors.grey300,
      }}
    />
  );
}
