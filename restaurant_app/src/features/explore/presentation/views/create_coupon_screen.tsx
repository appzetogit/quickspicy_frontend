import React, { useEffect, useRef, useState } from 'react';
import { Dimensions, ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { useProviderRef } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme, type AppThemeData } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { showDialog, showSnackBar } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { Text, TextInput } from '../../../../ui/Text';
import { offerRepositoryProvider } from '../../../offers/data/offer_repository';
import { CouponAudience, OfferDraft } from '../../../offers/domain/offer_model';
import { offerControllerProvider } from '../../../offers/presentation/controllers/offer_controller';

/** Flutter `TimeOfDay`. */
interface TimeOfDay {
  hour: number;
  minute: number;
}

// Monday first, the way a restaurant reads its week; values are the server's
// 0 = Sunday .. 6 = Saturday.
const DAYS: [number, string][] = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [0, 'Sun'],
];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** Dart `double.tryParse`. */
function tryParseDouble(s: string): number | null {
  if (s.length === 0) return null;
  const n = Number(s);
  return isNaN(n) ? null : n;
}
/** Dart `int.tryParse`. */
function tryParseInt(s: string): number | null {
  return /^[+-]?\d+$/.test(s) ? parseInt(s, 10) : null;
}

const isWhole = (v: number) => v === Math.round(v);
const rupees = (v: number) => (isWhole(v) ? `₹${v.toFixed(0)}` : `₹${v.toFixed(2)}`);
const hhmm = (t: TimeOfDay) => `${t.hour.toString().padStart(2, '0')}:${t.minute.toString().padStart(2, '0')}`;
/** intl `DateFormat('d MMM yyyy')`. */
const formatDate = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const dateOnly = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const isBefore = (a: Date, b: Date) => a.getTime() < b.getTime();

function today(): Date {
  return dateOnly(new Date());
}

export interface CreateCouponScreenProps {
  offerId?: string | null;
}

/**
 * Create a coupon, or edit one when [offerId] is given.
 *
 * Mirrors the server's rules so a restaurant hears about a problem while
 * filling the form, not after tapping save -- but the server still decides,
 * and its message is shown as-is when it refuses.
 */
export function CreateCouponScreen({ offerId = null }: CreateCouponScreenProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const isEdit = offerId != null;

  const [isPercentage, setIsPercentage] = useState(true);
  const [audience, setAudience] = useState<CouponAudience>(CouponAudience.everyone);
  const [couponCode, setCouponCode] = useState('');
  const [discountValue, setDiscountValue] = useState('');
  const [minOrderValue, setMinOrderValue] = useState('');
  const [maxDiscount, setMaxDiscount] = useState('');
  const [usageLimit, setUsageLimit] = useState('');
  const [perUserLimit, setPerUserLimit] = useState('1');
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [activeDays, setActiveDays] = useState<Set<number>>(new Set());
  const [allDay, setAllDay] = useState(true);
  const [from, setFrom] = useState<TimeOfDay>({ hour: 12, minute: 0 });
  const [to, setTo] = useState<TimeOfDay>({ hour: 15, minute: 0 });

  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(isEdit);
  const [codeLocked, setCodeLocked] = useState(false);
  const [usedCount, setUsedCount] = useState(0);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    if (isEdit) void load();
    return () => {
      mountedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showError = (message: string) => {
    showSnackBar({ message, backgroundColor: AppColors.error });
  };

  async function load() {
    try {
      const o = await ref.read(offerRepositoryProvider).get(offerId!);
      if (!mountedRef.current) return;
      const fmt = (v: number) => (isWhole(v) ? v.toFixed(0) : String(v));
      const clock = (s: string | null | undefined): TimeOfDay | null => {
        const parts = s?.split(':');
        if (parts == null || parts.length !== 2) return null;
        const h = tryParseInt(parts[0]);
        const m = tryParseInt(parts[1]);
        return h == null || m == null ? null : { hour: h, minute: m };
      };

      setCouponCode(o.couponCode);
      setIsPercentage(o.isPercentage);
      setDiscountValue(fmt(o.discountValue));
      setMaxDiscount(o.maxDiscount == null ? '' : fmt(o.maxDiscount));
      setMinOrderValue(o.minOrderValue > 0 ? fmt(o.minOrderValue) : '');
      setUsageLimit(o.usageLimit?.toString() ?? '');
      setPerUserLimit(o.perUserLimit?.toString() ?? '');
      setAudience(o.audience);
      setStartDate(o.startDate ?? null);
      setEndDate(o.endDate ?? null);
      setActiveDays(new Set<number>(o.activeDays));
      const f = clock(o.activeFromTime);
      const t = clock(o.activeToTime);
      setAllDay(f == null || t == null);
      if (f != null) setFrom(f);
      if (t != null) setTo(t);
      setCodeLocked(!o.canChangeCode);
      setUsedCount(o.usedCount);
      setIsLoading(false);
    } catch (e) {
      if (!mountedRef.current) return;
      showError(e instanceof ApiException ? e.message : 'Could not load this coupon.');
      router.pop();
    }
  }

  const pickDate = async ({ isStart }: { isStart: boolean }) => {
    const t = today();
    const initial = isStart ? (startDate ?? t) : (endDate ?? addDays(startDate ?? t, 30));
    const first = isStart ? (isEdit ? new Date(2020, 0, 1) : t) : (startDate ?? t);
    const picked = await showDatePicker({
      initialDate: isBefore(initial, first) ? first : initial,
      firstDate: first,
      lastDate: new Date(t.getFullYear() + 3, 0, 1),
    });
    if (picked == null) return;
    if (isStart) {
      setStartDate(picked);
      if (endDate != null && isBefore(endDate, picked)) setEndDate(null);
    } else {
      setEndDate(picked);
    }
  };

  const pickTime = async ({ isFrom }: { isFrom: boolean }) => {
    const picked = await showTimePicker({ initialTime: isFrom ? from : to });
    if (picked == null) return;
    if (isFrom) {
      setFrom(picked);
    } else {
      setTo(picked);
    }
  };

  const generateCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(8);
    // RN: react-native-get-random-values provides crypto.getRandomValues (Random.secure()).
    crypto.getRandomValues(bytes);
    setCouponCode(Array.from(bytes, (b) => chars[b % chars.length]).join(''));
  };

  /** The same wording customers see, built from the form as it stands. */
  const preview = (() => {
    const value = tryParseDouble(discountValue.trim()) ?? 0;
    const cap = tryParseDouble(maxDiscount.trim()) ?? 0;
    const min = tryParseDouble(minOrderValue.trim()) ?? 0;
    const perUser = tryParseInt(perUserLimit.trim()) ?? 0;
    const headline =
      value <= 0
        ? 'Your offer'
        : isPercentage
          ? `${value.toFixed(isWhole(value) ? 0 : 1)}% OFF${cap > 0 ? ` up to ${rupees(cap)}` : ''}`
          : `${rupees(value)} OFF`;

    const days = [...activeDays].sort((a, b) => a - b);
    let dayText: string | null = null;
    if (days.length > 0 && days.length < 7) {
      const contiguous = days.length >= 3 && days.every((d, i) => i === 0 || d === days[i - 1] + 1);
      dayText = contiguous
        ? `${DAY_NAMES[days[0]]}-${DAY_NAMES[days[days.length - 1]]}`
        : days.map((d) => DAY_NAMES[d]).join(', ');
    }

    const conditions: string[] = [];
    if (min > 0) conditions.push(`on orders above ${rupees(min)}`);
    if (dayText != null) conditions.push(dayText);
    if (!allDay) conditions.push(`${hhmm(from)}-${hhmm(to)}`);
    if (audience === CouponAudience.newToRestaurant) conditions.push('new customers only');
    if (audience === CouponAudience.firstOrder) conditions.push('first order only');
    if (perUser === 1) conditions.push('once per customer');
    if (perUser > 1) conditions.push(`${perUser} times per customer`);
    return { headline, conditions };
  })();

  const submit = async () => {
    const code = couponCode.trim().toUpperCase();
    const value = tryParseDouble(discountValue.trim());
    const cap = tryParseDouble(maxDiscount.trim());
    const min = tryParseDouble(minOrderValue.trim()) ?? 0;
    const usageText = usageLimit.trim();
    const perUserText = perUserLimit.trim();
    const usage = tryParseInt(usageText);
    const perUser = tryParseInt(perUserText);
    const t = today();

    let problem: string | null = null;
    if (!/^[A-Z0-9]{3,20}$/.test(code)) {
      problem = 'Coupon code must be 3-20 letters or numbers, with no spaces or symbols.';
    } else if (value == null || value <= 0) {
      problem = 'Enter a valid discount.';
    } else if (isPercentage && value > 100) {
      problem = 'A percentage discount cannot be more than 100%.';
    } else if (isPercentage && (cap == null || cap <= 0)) {
      problem = 'Set the most a customer can save on a percentage coupon.';
    } else if (!isPercentage && min <= value) {
      problem = `For a flat discount, the minimum order must be more than ${rupees(value)}, or small orders become free.`;
    } else if (usageText.length > 0 && (usage == null || usage < 1)) {
      problem = 'Total redemptions must be a whole number, 1 or more.';
    } else if (perUserText.length > 0 && (perUser == null || perUser < 1)) {
      problem = 'Redemptions per customer must be a whole number, 1 or more.';
    } else if (usage != null && perUser != null && perUser > usage) {
      problem = 'Redemptions per customer cannot be more than total redemptions.';
    } else if (isEdit && usage != null && usage < usedCount) {
      problem = `It has already been used ${usedCount} times; set total redemptions to at least that.`;
    } else if (endDate == null) {
      problem = 'Select an end date.';
    } else if (isBefore(endDate, t)) {
      // The end date covers that whole day, so today is still a valid end.
      problem = 'End date cannot be in the past.';
    } else if (startDate != null && isBefore(endDate, startDate)) {
      problem = 'End date must be on or after the start date.';
    } else if (!allDay && hhmm(from) === hhmm(to)) {
      problem = 'Start and end time cannot be the same.';
    }
    if (problem != null) {
      showError(problem);
      return;
    }

    const draft = new OfferDraft({
      couponCode: code,
      isPercentage,
      discountValue: value!,
      maxDiscount: isPercentage ? cap : null,
      minOrderValue: min,
      usageLimit: usage,
      perUserLimit: perUser,
      startDate,
      endDate: endDate!,
      audience,
      activeDays: [...activeDays].sort((a, b) => a - b),
      activeFromTime: allDay ? null : hhmm(from),
      activeToTime: allDay ? null : hhmm(to),
    });

    setIsSaving(true);
    try {
      const controller = ref.read(offerControllerProvider.notifier);
      if (isEdit) {
        await controller.save(offerId!, draft);
      } else {
        await controller.create(draft);
      }
      if (mountedRef.current) {
        showSnackBar({ message: isEdit ? 'Coupon updated' : 'Coupon created and live for customers' });
        router.pop();
      }
    } catch (e) {
      showError(e instanceof ApiException ? e.message : 'Failed to save coupon. Please try again.');
    } finally {
      if (mountedRef.current) setIsSaving(false);
    }
  };

  const isDark = theme.isDark;
  const muted = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const onSurface = theme.colorScheme.onSurface;
  const ctx: Ctx = { theme, isDark, muted, onSurface };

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
            <Icon name="arrow_back" color={onSurface} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ color: onSurface, fontWeight: '700', fontSize: 18 }}>
              {isEdit ? 'Edit Coupon' : 'Create Coupon'}
            </Text>
            <Text style={{ color: muted, fontSize: 13 }}>Funded by your restaurant</Text>
          </View>
        </View>
      </View>
      {isLoading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={AppColors.primary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 16 + insets.bottom }}
          keyboardShouldPersistTaps="handled"
        >
          {/* Preview */}
          <View
            style={{
              padding: 16,
              backgroundColor: theme.cardColor,
              borderRadius: 16,
              borderWidth: 1.5,
              borderColor: AppColors.primary,
            }}
          >
            <Text style={{ color: muted, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 }}>CUSTOMERS WILL SEE</Text>
            <View style={{ height: 8 }} />
            <Text style={{ fontWeight: '800', fontSize: 20, color: onSurface }}>{preview.headline}</Text>
            <View style={{ height: 4 }} />
            <Text style={{ color: muted, fontSize: 13 }}>
              Use code{' '}
              <Text style={{ color: onSurface, fontSize: 13, fontWeight: '700', letterSpacing: 1 }}>
                {couponCode.trim().length === 0 ? 'CODE' : couponCode.trim().toUpperCase()}
              </Text>
            </Text>
            {preview.conditions.length > 0 ? (
              <>
                <View style={{ height: 6 }} />
                <Text style={{ color: muted, fontSize: 12 }}>{preview.conditions.join(' · ')}</Text>
              </>
            ) : null}
          </View>
          <View style={{ height: 16 }} />
          <Section ctx={ctx} title="DISCOUNT">
            <LabelWithAsterisk ctx={ctx} text="Coupon Code" />
            {codeLocked ? (
              <View style={{ paddingBottom: 8 }}>
                <Text style={{ color: muted, fontSize: 12 }}>Customers have used this code, so it cannot change.</Text>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row' }}>
              <View style={{ flex: 1 }}>
                <Field
                  ctx={ctx}
                  value={couponCode}
                  onChange={setCouponCode}
                  hint="e.g. LUNCH50"
                  autoCapitalize="characters"
                  enabled={!codeLocked}
                  filter={(v) => v.replace(/[^A-Za-z0-9]/g, '').slice(0, 20)}
                />
              </View>
              {!codeLocked ? (
                <>
                  <View style={{ width: 8 }} />
                  <Pressable
                    onPress={generateCode}
                    style={{
                      height: 48,
                      paddingHorizontal: 24,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: theme.colorScheme.outline,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name="auto_fix_high" size={20} color={AppColors.primary} />
                  </Pressable>
                </>
              ) : null}
            </View>
            <View style={{ height: 16 }} />
            <LabelWithAsterisk ctx={ctx} text="Type" />
            <ChoiceRow
              ctx={ctx}
              options={[
                ['Percentage', isPercentage, () => setIsPercentage(true)],
                ['Flat amount', !isPercentage, () => setIsPercentage(false)],
              ]}
            />
            <View style={{ height: 16 }} />
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <LabelWithAsterisk ctx={ctx} text={isPercentage ? 'Discount %' : 'Discount ₹'} />
                <Field
                  ctx={ctx}
                  value={discountValue}
                  onChange={setDiscountValue}
                  hint={isPercentage ? 'e.g. 50' : 'e.g. 75'}
                  number
                />
              </View>
              {isPercentage ? (
                <>
                  <View style={{ width: 12 }} />
                  <View style={{ flex: 1 }}>
                    <LabelWithAsterisk ctx={ctx} text="Max discount ₹" />
                    <Field ctx={ctx} value={maxDiscount} onChange={setMaxDiscount} hint="e.g. 100" number />
                  </View>
                </>
              ) : null}
            </View>
            <View style={{ height: 16 }} />
            {isPercentage ? (
              <Label ctx={ctx} text="Minimum order ₹" />
            ) : (
              <LabelWithAsterisk ctx={ctx} text="Minimum order ₹" />
            )}
            <Field
              ctx={ctx}
              value={minOrderValue}
              onChange={setMinOrderValue}
              hint={isPercentage ? 'Leave empty for no minimum' : 'More than the discount'}
              number
            />
          </Section>
          <View style={{ height: 16 }} />
          <Section ctx={ctx} title="WHO CAN USE IT">
            <AudienceOption
              ctx={ctx}
              selected={audience === CouponAudience.everyone}
              onTap={() => setAudience(CouponAudience.everyone)}
              title="Everyone"
              hint="Any customer can use it"
            />
            <View style={{ height: 8 }} />
            <AudienceOption
              ctx={ctx}
              selected={audience === CouponAudience.newToRestaurant}
              onTap={() => setAudience(CouponAudience.newToRestaurant)}
              title="New to your restaurant"
              hint="Customers who have never ordered from you"
            />
            <View style={{ height: 8 }} />
            <AudienceOption
              ctx={ctx}
              selected={audience === CouponAudience.firstOrder}
              onTap={() => setAudience(CouponAudience.firstOrder)}
              title="First order on the app"
              hint="Customers placing their very first order"
            />
            <View style={{ height: 16 }} />
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Label ctx={ctx} text="Max per customer" />
                <Field ctx={ctx} value={perUserLimit} onChange={setPerUserLimit} hint="Unlimited" number integer />
              </View>
              <View style={{ width: 12 }} />
              <View style={{ flex: 1 }}>
                <Label ctx={ctx} text="Total redemptions" />
                <Field ctx={ctx} value={usageLimit} onChange={setUsageLimit} hint="Unlimited" number integer />
              </View>
            </View>
          </Section>
          <View style={{ height: 16 }} />
          <Section ctx={ctx} title="WHEN IT WORKS">
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Label ctx={ctx} text="Start date" />
                <TappableField
                  ctx={ctx}
                  text={startDate != null ? formatDate(startDate) : 'Starts now'}
                  hasValue={startDate != null}
                  icon="calendar_today_outlined"
                  onTap={() => void pickDate({ isStart: true })}
                />
              </View>
              <View style={{ width: 12 }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <LabelWithAsterisk ctx={ctx} text="End date" />
                <TappableField
                  ctx={ctx}
                  text={endDate != null ? formatDate(endDate) : 'Select date'}
                  hasValue={endDate != null}
                  icon="calendar_today_outlined"
                  onTap={() => void pickDate({ isStart: false })}
                />
              </View>
            </View>
            <View style={{ height: 16 }} />
            <Label ctx={ctx} text="Days" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {DAYS.map(([day, label]) => {
                const selected = activeDays.has(day);
                return (
                  <Pressable
                    key={day}
                    onPress={() => {
                      const next = new Set(activeDays);
                      if (selected) {
                        next.delete(day);
                      } else {
                        next.add(day);
                      }
                      setActiveDays(next);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      height: 32,
                      paddingHorizontal: 12,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: selected ? 'transparent' : theme.colorScheme.outline,
                      backgroundColor: selected ? withAlpha(AppColors.primary, 0.15) : 'transparent',
                    }}
                  >
                    {selected ? (
                      <>
                        <Icon name="check" size={18} color={onSurface} />
                        <View style={{ width: 4 }} />
                      </>
                    ) : null}
                    <Text style={{ fontSize: 14, fontWeight: '500', color: onSurface }}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ paddingTop: 6 }}>
              <Text style={{ color: muted, fontSize: 12 }}>
                {activeDays.size === 0 ? 'No days selected = every day' : 'Only on the selected days'}
              </Text>
            </View>
            <View style={{ height: 16 }} />
            <Label ctx={ctx} text="Hours" />
            <ChoiceRow
              ctx={ctx}
              options={[
                ['All day', allDay, () => setAllDay(true)],
                ['Specific hours', !allDay, () => setAllDay(false)],
              ]}
            />
            {!allDay ? (
              <>
                <View style={{ height: 12 }} />
                <View style={{ flexDirection: 'row' }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <TappableField
                      ctx={ctx}
                      text={`From  ${hhmm(from)}`}
                      hasValue
                      icon="schedule"
                      onTap={() => void pickTime({ isFrom: true })}
                    />
                  </View>
                  <View style={{ width: 12 }} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <TappableField
                      ctx={ctx}
                      text={`To  ${hhmm(to)}`}
                      hasValue
                      icon="schedule"
                      onTap={() => void pickTime({ isFrom: false })}
                    />
                  </View>
                </View>
                <View style={{ paddingTop: 6 }}>
                  <Text style={{ color: muted, fontSize: 12 }}>
                    India time. An end before the start runs overnight, e.g. 22:00 to 02:00.
                  </Text>
                </View>
              </>
            ) : null}
          </Section>
          <View style={{ height: 32 }} />
          <Pressable
            onPress={isSaving ? undefined : () => void submit()}
            disabled={isSaving}
            style={{
              height: 52,
              borderRadius: 12,
              backgroundColor: isSaving ? withAlpha(onSurface, 0.12) : AppColors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {isSaving ? (
              <ActivityIndicator size="small" color={Colors.white} />
            ) : (
              <Text style={{ fontWeight: '700', fontSize: 16, color: Colors.white }}>
                {isEdit ? 'Save changes' : 'Create coupon'}
              </Text>
            )}
          </Pressable>
          <View style={{ height: 32 }} />
        </ScrollView>
      )}
    </View>
  );
}

interface Ctx {
  theme: AppThemeData;
  isDark: boolean;
  muted: string;
  onSurface: string;
}

const fieldBg = (ctx: Ctx) => (ctx.isDark ? AppColors.surfaceVariantDark : '#F9FAFB');
const fieldBorder = (ctx: Ctx) => withAlpha(ctx.theme.dividerColor, 0.3);

function AudienceOption({
  ctx,
  selected,
  onTap,
  title,
  hint,
}: {
  ctx: Ctx;
  selected: boolean;
  onTap: () => void;
  title: string;
  hint: string;
}) {
  return (
    <Pressable
      onPress={onTap}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 14,
        paddingVertical: 12,
        backgroundColor: selected ? withAlpha(AppColors.primary, 0.08) : fieldBg(ctx),
        borderRadius: 12,
        borderWidth: 1,
        borderColor: selected ? AppColors.primary : fieldBorder(ctx),
      }}
    >
      <Icon
        name={selected ? 'radio_button_checked' : 'radio_button_unchecked'}
        color={selected ? AppColors.primary : ctx.muted}
        size={20}
      />
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', color: ctx.onSurface }}>{title}</Text>
        <Text style={{ color: ctx.muted, fontSize: 12 }}>{hint}</Text>
      </View>
    </Pressable>
  );
}

function ChoiceRow({ ctx, options }: { ctx: Ctx; options: [string, boolean, () => void][] }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {options.map(([label, selected, onTap], i) => (
        <React.Fragment key={label}>
          {i > 0 ? <View style={{ width: 8 }} /> : null}
          <Pressable
            onPress={onTap}
            style={{
              flex: 1,
              height: 44,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: selected ? withAlpha(AppColors.primary, 0.12) : fieldBg(ctx),
              borderRadius: 12,
              borderWidth: 1,
              borderColor: selected ? AppColors.primary : fieldBorder(ctx),
            }}
          >
            <Text style={{ fontWeight: '700', color: selected ? AppColors.primary : ctx.onSurface }}>{label}</Text>
          </Pressable>
        </React.Fragment>
      ))}
    </View>
  );
}

function Section({ ctx, title, children }: { ctx: Ctx; title: string; children: React.ReactNode }) {
  return (
    <View
      style={{
        padding: 16,
        backgroundColor: ctx.theme.cardColor,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: fieldBorder(ctx),
      }}
    >
      <Text style={{ fontWeight: '700', fontSize: 14, letterSpacing: 0.5, color: ctx.onSurface }}>{title}</Text>
      <View style={{ height: 16 }} />
      {children}
    </View>
  );
}

function Label({ ctx, text }: { ctx: Ctx; text: string }) {
  return (
    <View style={{ paddingBottom: 8 }}>
      <Text style={{ fontWeight: '700', fontSize: 14, color: ctx.onSurface }}>{text}</Text>
    </View>
  );
}

function LabelWithAsterisk({ ctx, text }: { ctx: Ctx; text: string }) {
  return (
    <View style={{ paddingBottom: 8 }}>
      <Text style={{ fontWeight: '700', fontSize: 14, color: ctx.onSurface }}>
        {text}
        <Text style={{ fontWeight: '700', fontSize: 14, color: Colors.red }}> *</Text>
      </Text>
    </View>
  );
}

function Field({
  ctx,
  value,
  onChange,
  hint,
  number = false,
  autoCapitalize = 'none',
  enabled = true,
  integer = false,
  filter,
}: {
  ctx: Ctx;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  number?: boolean;
  autoCapitalize?: 'none' | 'characters';
  enabled?: boolean;
  integer?: boolean;
  /** Flutter inputFormatters; returns the accepted text. */
  filter?: (v: string) => string;
}) {
  const handle = (next: string) => {
    if (filter) {
      onChange(filter(next));
    } else if (number) {
      if (integer) {
        onChange(next.replace(/\D/g, ''));
      } else if (/^\d*\.?\d*$/.test(next)) {
        onChange(next);
      }
    } else {
      onChange(next);
    }
  };
  return (
    <View
      style={{
        height: 48,
        backgroundColor: fieldBg(ctx),
        borderRadius: 12,
        borderWidth: 1,
        borderColor: fieldBorder(ctx),
        justifyContent: 'center',
      }}
    >
      <TextInput
        value={value}
        onChangeText={handle}
        editable={enabled}
        keyboardType={number ? (integer ? 'number-pad' : 'decimal-pad') : 'default'}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        placeholder={hint}
        placeholderTextColor={ctx.isDark ? AppColors.textSecondaryDark : '#9CA3AF'}
        style={{
          paddingHorizontal: 16,
          paddingVertical: 0,
          height: 46,
          fontSize: 14,
          ...(enabled ? {} : { color: ctx.muted }),
        }}
      />
    </View>
  );
}

function TappableField({
  ctx,
  text,
  hasValue,
  icon,
  onTap,
}: {
  ctx: Ctx;
  text: string;
  hasValue: boolean;
  icon: string;
  onTap: () => void;
}) {
  return (
    <Pressable
      onPress={onTap}
      style={{
        height: 48,
        paddingHorizontal: 12,
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'stretch',
        minWidth: 0,
        overflow: 'hidden',
        backgroundColor: fieldBg(ctx),
        borderRadius: 12,
        borderWidth: 1,
        borderColor: fieldBorder(ctx),
      }}
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={{
          flex: 1,
          minWidth: 0,
          flexShrink: 1,
          fontSize: 14,
          color: hasValue ? ctx.onSurface : ctx.isDark ? AppColors.textSecondaryDark : '#9CA3AF',
        }}
      >
        {text}
      </Text>
      <View style={{ marginLeft: 6, flexShrink: 0 }}>
        <Icon name={icon} size={16} color={withAlpha(ctx.onSurface, 0.6)} />
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// RN: Material showDatePicker / showTimePicker have no installed RN package;
// these dialogs give the same choice (a calendar month, an hour and minute).
// ---------------------------------------------------------------------------

function showDatePicker(opts: { initialDate: Date; firstDate: Date; lastDate: Date }): Promise<Date | undefined> {
  return showDialog<Date>({
    builder: (close) => <DatePickerDialog {...opts} onDone={(d) => close(d)} />,
  });
}

function DatePickerDialog({
  initialDate,
  firstDate,
  lastDate,
  onDone,
}: {
  initialDate: Date;
  firstDate: Date;
  lastDate: Date;
  onDone: (d: Date | undefined) => void;
}) {
  const theme = useAppTheme();
  const onSurface = theme.colorScheme.onSurface;
  const [selected, setSelected] = useState(dateOnly(initialDate));
  const [month, setMonth] = useState(new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));
  const first = dateOnly(firstDate);
  const last = dateOnly(lastDate);

  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const leading = month.getDay(); // Sunday-first grid, like Material's en_US picker
  const cells: (Date | null)[] = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ];
  const canPrev = !isBefore(new Date(month.getFullYear(), month.getMonth(), 0), first);
  const canNext = !isBefore(last, new Date(month.getFullYear(), month.getMonth() + 1, 1));

  return (
    <View style={{ width: Math.min(300, Dimensions.get('window').width - 128) }}>
      <Text style={{ fontSize: 12, color: withAlpha(onSurface, 0.6) }}>Select date</Text>
      <Text style={{ fontSize: 26, color: onSurface, marginTop: 8 }}>
        {`${DAY_NAMES[selected.getDay()]}, ${MONTHS[selected.getMonth()]} ${selected.getDate()}`}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 16, marginBottom: 8 }}>
        <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: onSurface }}>
          {`${MONTHS_LONG[month.getMonth()]} ${month.getFullYear()}`}
        </Text>
        <Pressable
          disabled={!canPrev}
          onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          style={{ padding: 8, opacity: canPrev ? 1 : 0.3 }}
        >
          <Icon name="chevron_left" color={onSurface} />
        </Pressable>
        <Pressable
          disabled={!canNext}
          onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          style={{ padding: 8, opacity: canNext ? 1 : 0.3 }}
        >
          <Icon name="chevron_right" color={onSurface} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <Text key={i} style={{ width: `${100 / 7}%`, textAlign: 'center', fontSize: 12, color: withAlpha(onSurface, 0.6) }}>
            {d}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
        {cells.map((d, i) => {
          if (d == null) return <View key={`e${i}`} style={{ width: `${100 / 7}%`, height: 40 }} />;
          const disabled = isBefore(d, first) || isBefore(last, d);
          const isSel = d.getTime() === selected.getTime();
          const isToday = d.getTime() === today().getTime();
          return (
            <Pressable
              key={i}
              disabled={disabled}
              onPress={() => setSelected(d)}
              style={{ width: `${100 / 7}%`, height: 40, alignItems: 'center', justifyContent: 'center' }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: isSel ? AppColors.primary : 'transparent',
                  borderWidth: isToday && !isSel ? 1 : 0,
                  borderColor: AppColors.primary,
                }}
              >
                <Text
                  style={{
                    fontSize: 14,
                    color: isSel ? Colors.white : disabled ? withAlpha(onSurface, 0.38) : isToday ? AppColors.primary : onSurface,
                  }}
                >
                  {`${d.getDate()}`}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <DialogActions onCancel={() => onDone(undefined)} onOk={() => onDone(selected)} />
    </View>
  );
}

function showTimePicker(opts: { initialTime: TimeOfDay }): Promise<TimeOfDay | undefined> {
  return showDialog<TimeOfDay>({
    builder: (close) => <TimePickerDialog initialTime={opts.initialTime} onDone={(t) => close(t)} />,
  });
}

function TimePickerDialog({
  initialTime,
  onDone,
}: {
  initialTime: TimeOfDay;
  onDone: (t: TimeOfDay | undefined) => void;
}) {
  const theme = useAppTheme();
  const onSurface = theme.colorScheme.onSurface;
  const [hour, setHour] = useState(initialTime.hour);
  const [minute, setMinute] = useState(initialTime.minute);

  const spinner = (value: number, onChange: (v: number) => void, mod: number, step: number) => (
    <View style={{ alignItems: 'center' }}>
      <Pressable onPress={() => onChange((value + step) % mod)} style={{ padding: 8 }}>
        <Icon name="keyboard_arrow_up" size={32} color={onSurface} />
      </Pressable>
      <View
        style={{
          width: 96,
          height: 80,
          borderRadius: 8,
          backgroundColor: withAlpha(AppColors.primary, 0.12),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 45, color: AppColors.primary }}>{value.toString().padStart(2, '0')}</Text>
      </View>
      <Pressable onPress={() => onChange((value - step + mod) % mod)} style={{ padding: 8 }}>
        <Icon name="keyboard_arrow_down" size={32} color={onSurface} />
      </Pressable>
    </View>
  );

  return (
    <View>
      <Text style={{ fontSize: 12, color: withAlpha(onSurface, 0.6) }}>Select time</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 16 }}>
        {spinner(hour, setHour, 24, 1)}
        <Text style={{ fontSize: 45, color: onSurface, marginHorizontal: 8 }}>:</Text>
        {spinner(minute, setMinute, 60, 1)}
      </View>
      <DialogActions onCancel={() => onDone(undefined)} onOk={() => onDone({ hour, minute })} />
    </View>
  );
}

function DialogActions({ onCancel, onOk }: { onCancel: () => void; onOk: () => void }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 16, gap: 8 }}>
      <Pressable onPress={onCancel} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
        <Text style={{ color: AppColors.primary, fontWeight: '500' }}>Cancel</Text>
      </Pressable>
      <Pressable onPress={onOk} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
        <Text style={{ color: AppColors.primary, fontWeight: '500' }}>OK</Text>
      </Pressable>
    </View>
  );
}
