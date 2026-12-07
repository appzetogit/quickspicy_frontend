import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { AppRefreshIndicator } from '../../../../core/widgets/app_refresh_indicator';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme, type AppThemeData } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { insertOverlay, showDialog, showSnackBar } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { Text } from '../../../../ui/Text';
import type { OfferModel } from '../../../offers/domain/offer_model';
import { offerControllerProvider } from '../../../offers/presentation/controllers/offer_controller';

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** intl `DateFormat('d MMM yyyy')`. */
function _formatDate(d: Date): string {
  return `${d.getDate()} ${_months[d.getMonth()]} ${d.getFullYear()}`;
}

const _inr = new Intl.NumberFormat('en-IN');

/** `₹` + `NumberFormat.decimalPattern('en_IN').format(v.round())`. */
function _rupees(v: number): string {
  return `₹${_inr.format(Math.sign(v) * Math.round(Math.abs(v)))}`;
}

/** Label and colour for each server lifecycle state. */
function _stateStyle(state: string): [string, string] {
  switch (state) {
    case 'live':
      return ['LIVE', AppColors.primary];
    case 'scheduled':
      return ['SCHEDULED', Colors.blue];
    case 'paused':
      return ['PAUSED', AppColors.warning];
    case 'exhausted':
      return ['LIMIT REACHED', Colors.grey];
    case 'expired':
      return ['EXPIRED', Colors.grey];
    default:
      return ['ENDED', Colors.grey];
  }
}

/**
 * A restaurant's coupons, split into those still running and those finished.
 *
 * Each card's status, headline and results come from the server; the screen
 * only arranges them.
 */
export function OffersScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const offersAsync = useWatch(offerControllerProvider);

  const [showRunning, setShowRunning] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const mountedRef = useRef(true);
  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const isDark = theme.isDark;
  const muted = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const onSurface = theme.colorScheme.onSurface;

  const openForm = async (offerId?: string) => {
    await router.push(offerId == null ? '/create-coupon' : `/edit-coupon/${offerId}`);
    if (mountedRef.current) void ref.read(offerControllerProvider.notifier).refresh();
  };

  const run = async (offer: OfferModel, action: () => Promise<void>, done: string) => {
    setBusyId(offer.id);
    try {
      await action();
      if (mountedRef.current) {
        showSnackBar({ message: done });
      }
    } catch (e) {
      if (mountedRef.current) {
        showSnackBar({
          message: e instanceof ApiException ? e.message : 'Something went wrong.',
          backgroundColor: AppColors.error,
        });
      }
    } finally {
      if (mountedRef.current) setBusyId(null);
    }
  };

  const confirm = async (title: string, body: string, action: string): Promise<boolean> => {
    const ok = await showDialog<boolean>({
      builder: (close) => (
        <View>
          <Text style={{ fontSize: 24, marginBottom: 16, color: onSurface }}>{title}</Text>
          <Text style={{ fontSize: 14, marginBottom: 24, color: withAlpha(onSurface, 0.8) }}>{body}</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
              <Text style={{ color: theme.colorScheme.primary, fontWeight: '500' }}>Cancel</Text>
            </Pressable>
            <Pressable onPress={() => close(true)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
              <Text style={{ color: Colors.red, fontWeight: '500' }}>{action}</Text>
            </Pressable>
          </View>
        </View>
      ),
    });
    return ok === true;
  };

  const onMenu = async (offer: OfferModel, value: string) => {
    const controller = ref.read(offerControllerProvider.notifier);
    switch (value) {
      case 'edit':
        await openForm(offer.id);
        break;
      case 'pause':
        await run(offer, () => controller.setStatus(offer.id, 'paused'), 'Coupon paused');
        break;
      case 'resume':
        await run(offer, () => controller.setStatus(offer.id, 'active'), 'Coupon resumed');
        break;
      case 'end':
        if (
          await confirm(
            `End ${offer.couponCode}?`,
            'Customers will no longer be able to use it. Its results are kept.',
            'End offer',
          )
        ) {
          await run(offer, () => controller.setStatus(offer.id, 'inactive'), 'Coupon ended');
        }
        break;
      case 'delete':
        if (
          await confirm(
            `Delete ${offer.couponCode}?`,
            'This permanently removes the coupon. It has never been used.',
            'Delete',
          )
        ) {
          await run(offer, () => controller.delete(offer.id), 'Coupon deleted');
        }
        break;
    }
  };

  const tab = (label: string, selected: boolean, onTap: () => void) => (
    <Pressable
      onPress={onTap}
      style={{
        paddingHorizontal: 14,
        paddingVertical: 8,
        backgroundColor: selected ? onSurface : isDark ? AppColors.surfaceVariantDark : '#F1F2F6',
        borderRadius: 20,
      }}
    >
      <Text
        style={{
          fontSize: 12,
          fontWeight: '700',
          color: selected ? theme.scaffoldBackgroundColor : muted,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );

  const body = offersAsync.when({
    loading: () => (
      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={theme.colorScheme.primary} size="large" />
      </ScrollView>
    ),
    error: (error) => (
      <ScrollView>
        <View style={{ padding: 24 }}>
          <Text style={{ textAlign: 'center' }}>
            {error instanceof ApiException ? error.message : 'Failed to load offers.'}
          </Text>
        </View>
      </ScrollView>
    ),
    data: (offers) => {
      const running = offers.filter((o) => o.isRunning);
      const past = offers.filter((o) => !o.isRunning);
      const shown = showRunning ? running : past;

      return (
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          {offers.length > 0 && (
            <>
              <View style={{ flexDirection: 'row' }}>
                {tab(`Running (${running.length})`, showRunning, () => setShowRunning(true))}
                <View style={{ width: 8 }} />
                {tab(`Past (${past.length})`, !showRunning, () => setShowRunning(false))}
              </View>
              <View style={{ height: 16 }} />
            </>
          )}
          {shown.length === 0 ? (
            <View style={{ paddingVertical: 64, paddingHorizontal: 24 }}>
              <Text style={{ textAlign: 'center', color: muted }}>
                {offers.length === 0
                  ? 'No coupons yet. Offers like "50% off up to ₹100" bring in new customers and bigger orders. Tap "Add New" to create one.'
                  : showRunning
                    ? 'No running coupons. Tap "Add New" to create one.'
                    : 'Ended and expired coupons appear here.'}
              </Text>
            </View>
          ) : (
            shown.map((offer) => (
              <React.Fragment key={offer.id}>
                <View style={{ opacity: busyId === offer.id ? 0.5 : 1 }}>
                  <CouponCard
                    offer={offer}
                    theme={theme}
                    muted={muted}
                    menuEnabled={busyId !== offer.id}
                    onMenu={(value) => void onMenu(offer, value)}
                  />
                </View>
                <View style={{ height: 16 }} />
              </React.Fragment>
            ))
          )}
          <View style={{ height: 64 }} />
        </ScrollView>
      );
    },
  });

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      {/* AppBar */}
      <View
        style={{
          paddingTop: insets.top,
          backgroundColor: theme.scaffoldBackgroundColor,
        }}
      >
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={() => {
              if (router.canPop()) router.pop();
            }}
            style={styles.leading}
          >
            <Icon name="arrow_back" color={onSurface} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ color: onSurface, fontWeight: '700', fontSize: 18 }}>Offers & Coupons</Text>
            <Text style={{ color: muted, fontSize: 13 }}>Discounts funded by your restaurant</Text>
          </View>
          <View style={{ paddingRight: 16 }}>
            <Pressable
              onPress={() => void openForm()}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: AppColors.primary,
                borderRadius: 8,
                paddingHorizontal: 12,
                paddingVertical: 8,
                elevation: 1,
                shadowColor: '#000',
                shadowOpacity: 0.15,
                shadowRadius: 1,
                shadowOffset: { width: 0, height: 1 },
              }}
            >
              <Icon name="add" color={Colors.white} size={16} />
              <View style={{ width: 8 }} />
              <Text style={{ fontWeight: '700', fontSize: 13, color: Colors.white }}>Add New</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <View style={{ flex: 1 }}>
        <AppRefreshIndicator onRefresh={() => ref.read(offerControllerProvider.notifier).refresh()} child={body} />
      </View>

    </View>
  );
}

function CouponCard({
  offer,
  theme,
  muted,
  menuEnabled,
  onMenu,
}: {
  offer: OfferModel;
  theme: AppThemeData;
  muted: string;
  menuEnabled: boolean;
  onMenu: (value: string) => void;
}) {
  const onSurface = theme.colorScheme.onSurface;
  const [stateLabel, stateColor] = _stateStyle(offer.state);
  const dateRange = `${offer.startDate != null ? _formatDate(offer.startDate) : 'Now'} → ${
    offer.endDate != null ? _formatDate(offer.endDate) : 'No end date'
  }`;

  const menuItems: MenuItem[] = [
    { value: 'edit', label: 'Edit' },
    ...(offer.canPause ? [{ value: 'pause', label: 'Pause' }] : []),
    ...(offer.canResume ? [{ value: 'resume', label: 'Resume' }] : []),
    ...(offer.isRunning ? [{ value: 'end', label: 'End offer', color: Colors.red }] : []),
    ...(offer.canDelete ? [{ value: 'delete', label: 'Delete', color: Colors.red }] : []),
  ];

  const stat = (label: string, value: string) => (
    <View style={{ flex: 1 }}>
      <Text style={{ color: muted, fontSize: 9, fontWeight: '700', letterSpacing: 0.5 }}>{label}</Text>
      <View style={{ height: 2 }} />
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{ fontWeight: '700', fontSize: 14, color: onSurface }}
      >
        {value}
      </Text>
    </View>
  );

  return (
    <View
      style={{
        backgroundColor: theme.cardColor,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.5),
      }}
    >
      <View
        style={{
          height: 4,
          backgroundColor: offer.state === 'live' ? AppColors.primary : withAlpha(Colors.grey, 0.5),
          borderTopLeftRadius: 12,
          borderTopRightRadius: 12,
        }}
      />
      <View style={{ padding: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 4,
              backgroundColor: withAlpha(stateColor, 0.12),
              borderRadius: 4,
            }}
          >
            <Text
              style={{
                color: stateColor === Colors.grey ? Colors.grey700 : stateColor,
                fontSize: 10,
                fontWeight: '700',
                letterSpacing: 0.5,
              }}
            >
              {stateLabel}
            </Text>
          </View>
          <PopupMenuButton
            enabled={menuEnabled}
            items={menuItems}
            onSelected={onMenu}
            iconColor={withAlpha(onSurface, 0.6)}
            theme={theme}
          />
        </View>
        <View style={{ height: 8 }} />
        <Text style={{ fontWeight: '800', fontSize: 20, color: onSurface }}>{offer.displayHeadline}</Text>
        {offer.conditions.length > 0 && (
          <>
            <View style={{ height: 4 }} />
            <Text style={{ color: muted, fontSize: 12 }}>{offer.conditions.join(' · ')}</Text>
          </>
        )}
        <View style={{ height: 12 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View
            style={{
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: theme.dividerColor,
            }}
          >
            <Text style={{ fontWeight: '700', letterSpacing: 1.5, color: onSurface }}>{offer.couponCode}</Text>
          </View>
          <Pressable
            accessibilityLabel="Copy code"
            onPress={() => {
              void Clipboard.setStringAsync(offer.couponCode);
              showSnackBar({ message: 'Code copied' });
            }}
            style={styles.iconButton}
          >
            <Icon name="copy" size={18} color={AppColors.primary} />
          </Pressable>
        </View>
        <View style={{ height: 12 }} />
        <View style={{ height: 1, backgroundColor: withAlpha(theme.dividerColor, 0.5) }} />
        <View style={{ height: 12 }} />
        <View style={{ flexDirection: 'row' }}>
          {stat('REDEEMED', `${offer.usedCount}${offer.usageLimit != null ? ` / ${offer.usageLimit}` : ''}`)}
          {stat('CUSTOMERS', `${offer.results.customers}`)}
          {stat('SALES', _rupees(offer.results.sales))}
          {stat('DISCOUNT', _rupees(offer.results.discountGiven))}
        </View>
        <View style={{ height: 12 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Icon name="calendar_today_outlined" size={14} color={muted} />
          <View style={{ width: 8 }} />
          <Text style={{ flex: 1, color: muted, fontSize: 12 }}>{dateRange}</Text>
        </View>
      </View>
    </View>
  );
}

interface MenuItem {
  value: string;
  label: string;
  color?: string;
}

/** Material `PopupMenuButton`: the menu opens anchored over the button. */
function PopupMenuButton({
  enabled,
  items,
  onSelected,
  iconColor,
  theme,
}: {
  enabled: boolean;
  items: MenuItem[];
  onSelected: (value: string) => void;
  iconColor: string;
  theme: AppThemeData;
}) {
  const anchor = useRef<View>(null);

  const open = () => {
    anchor.current?.measureInWindow((x, y, width) => {
      insertOverlay((close) => (
        <Pressable style={StyleSheet.absoluteFill} onPress={close}>
          <View
            style={{
              position: 'absolute',
              top: y,
              left: Math.max(8, x + width - 160),
              minWidth: 160,
              paddingVertical: 8,
              backgroundColor: theme.isDark ? '#2B2930' : Colors.white,
              borderRadius: 4,
              elevation: 8,
              shadowColor: '#000',
              shadowOpacity: 0.2,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 4 },
            }}
          >
            {items.map((item) => (
              <Pressable
                key={item.value}
                onPress={() => {
                  close();
                  onSelected(item.value);
                }}
                style={{ height: 48, justifyContent: 'center', paddingHorizontal: 12 }}
              >
                <Text style={item.color != null ? { color: item.color } : undefined}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      ));
    });
  };

  return (
    <Pressable ref={anchor} disabled={!enabled} onPress={open} style={styles.iconButton}>
      <Icon name="more_vert" size={20} color={enabled ? iconColor : withAlpha(iconColor, 0.38)} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  leading: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
