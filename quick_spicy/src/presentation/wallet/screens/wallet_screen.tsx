import React, { useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, View, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGrowingList } from '../../common_widgets/use_growing_list';
import { AppRefreshIndicator } from '../../common_widgets/app_refresh_indicator';
import { AppSnackbar, AppSnackbarType } from '../../common_widgets/app_snackbar';
import { Haptics } from '../../../core/utils/haptics';
import { rupees } from '../../../core/utils/money';
import { AppColors, Colors, usePalette, withAlpha, type Palette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { RouteNames } from '../../navigation/route_names';
import { WalletFilterTab, WalletStatus } from '../viewmodels/wallet_state';
import { walletViewModelProvider } from '../viewmodels/wallet_viewmodel';
import { Text, TextInput } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { showModalBottomSheet } from '../../../ui/overlay';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';

/** Flutter BoxShadow(color: black @ alpha, blurRadius, offset(0, dy)). */
function boxShadow(color: string, opacity: number, blur: number, dy: number): ViewStyle {
  return {
    shadowColor: color,
    shadowOpacity: opacity,
    shadowRadius: blur / 2,
    shadowOffset: { width: 0, height: dy },
    elevation: Math.max(1, Math.round(blur / 4)),
  };
}

const PRESETS = [
  { amount: '₹200', value: 200 },
  { amount: '₹500', value: 500 },
  { amount: '₹1,000', value: 1000 },
  { amount: '₹2,000', value: 2000 },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// 5. Recent Transactions date label.
function formatTxDate(at: Date | null | undefined): string {
  if (at == null) return '';
  const hour = at.getHours();
  const h = hour % 12 === 0 ? 12 : hour % 12;
  const m = at.getMinutes().toString().padStart(2, '0');
  return `${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}, ${h}:${m} ${hour >= 12 ? 'PM' : 'AM'}`;
}

export function WalletScreen() {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const s = useWatch(walletViewModelProvider);
  // The wallet state outlives this screen; refetch on every visit so a refund
  // credited after a cancellation (or any other change) is listed.
  const isFocused = useIsFocused();
  useEffect(() => {
    if (isFocused) void ref.read(walletViewModelProvider.notifier).refresh();
  }, [isFocused, ref]);

  const [amount, setAmount] = useState('500');
  const [selectedPresetIndex, setSelectedPresetIndex] = useState(1); // ₹500 selected by default
  const list = useGrowingList(s.filteredTransactions.length);
  const scrollController = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const viewportH = useRef(0);
  const contentH = useRef(0);
  const addMoneyY = useRef(0);
  const transactionsY = useRef(0);
  const mountedRef = useRef(true);
  React.useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  // Scrollable.ensureVisible(alignment: 0): bring the section's top to the top
  // of the viewport, clamped to the scroll extent.
  const scrollToKey = (key: React.MutableRefObject<number>) => {
    const max = Math.max(0, contentH.current - viewportH.current);
    const target = Math.min(Math.max(0, key.current), max);
    scrollController.current?.scrollTo({ y: target, animated: true });
  };

  const handleAddMoney = async () => {
    Haptics.medium();
    Keyboard.dismiss();
    const raw = amount.replace(/₹/g, '').replace(/,/g, '').trim();
    const parsed = raw.length === 0 ? NaN : Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      AppSnackbar.error('Please enter a valid amount to add.');
      return;
    }

    const msg = await ref.read(walletViewModelProvider.notifier).addMoney(parsed);
    if (mountedRef.current) {
      const ok = msg.toLowerCase().includes('success') || msg.toLowerCase().includes('completed');
      AppSnackbar.show(msg, { type: ok ? AppSnackbarType.success : AppSnackbarType.warning });
    }
  };

  const showSecurityModal = () => {
    Haptics.light();
    void showModalBottomSheet({
      borderRadius: 24,
      builder: (close) => <SecuritySheet onClose={() => close()} />,
    });
  };

  const isDark = theme.isDark;
  const ink = palette.fg('#0F172A');

  // ---- 1. Top Navigation Header Row -----------------------------------------
  const topHeader = (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 12,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}
    >
      <View style={{ flexDirection: 'row' }}>
        {/* Circular Back Button */}
        <Pressable
          onPress={() => {
            Haptics.light();
            if (router.canPop()) {
              router.pop();
            } else {
              router.go(RouteNames.home);
            }
          }}
        >
          <View
            style={[
              {
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: palette.bg(Colors.white),
                borderWidth: 1,
                borderColor: palette.line('#E2E8F0'),
                alignItems: 'center',
                justifyContent: 'center',
              },
              boxShadow('#000000', 0.03, 6, 2),
            ]}
          >
            <Icon name="arrow_back_rounded" color={ink} size={20} />
          </View>
        </Pressable>
      </View>

      <Text style={{ fontSize: 18, fontWeight: '900', color: ink, letterSpacing: -0.3 }}>My Wallet</Text>

      {/* Transaction History Button */}
      <Pressable
        onPress={() => {
          Haptics.light();
          ref.read(walletViewModelProvider.notifier).setFilterTab(WalletFilterTab.all);
          scrollToKey(transactionsY);
        }}
        style={{ flexDirection: 'row', alignItems: 'center' }}
      >
        <Icon name="history_rounded" size={16} color={AppColors.primary} />
        <View style={{ width: 4 }} />
        <Text style={{ fontSize: 12, fontWeight: '800', color: AppColors.primary }}>History</Text>
      </Pressable>
    </View>
  );

  // ---- 2. Hero Wallet Balance Banner Card -----------------------------------
  const coins = s.wallet.referralEarnings.toFixed(0);
  const heroWalletCard = (
    <View style={[{ borderRadius: 22 }, boxShadow('#4D1600', 0.3, 12, 4)]}>
      <LinearGradient
        colors={['#691E00', '#4D1600']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ padding: 18, borderRadius: 22, flexDirection: 'row', alignItems: 'center' }}
      >
        {/* Left Column: Total Wallet Balance */}
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, color: Colors.white70, fontWeight: '500' }}>Total Wallet Balance</Text>
          <View style={{ height: 4 }} />
          {s.status === WalletStatus.loading ? (
            <View style={{ height: 38, justifyContent: 'center', alignItems: 'flex-start' }}>
              <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator size="small" color={Colors.white} />
              </View>
            </View>
          ) : (
            <Text style={{ fontSize: 32, fontWeight: '900', color: Colors.white, letterSpacing: -0.5 }}>
              {`₹${s.wallet.balance.toFixed(2)}`}
            </Text>
          )}
          <View style={{ height: 10 }} />
          <View style={{ flexDirection: 'row' }}>
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 2,
                backgroundColor: withAlpha(palette.bg(Colors.white), 0.15),
                borderRadius: 6,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <Icon name="shield_outlined" color={Colors.white} size={12} />
              <View style={{ width: 4 }} />
              <Text style={{ color: Colors.white, fontSize: 9.5, fontWeight: '700' }}>Secure payments</Text>
            </View>
          </View>
        </View>

        {/* Vertical Dashed Separator Line */}
        <View style={{ width: 1, height: 75, backgroundColor: withAlpha(palette.bg(Colors.white), 0.2) }} />
        <View style={{ width: 14 }} />

        {/* Right Column: referral earnings (rupees) */}
        <Pressable
          onPress={() => {
            Haptics.light();
            void router.push(RouteNames.referral);
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontSize: 12 }}>💰 </Text>
            <Text style={{ fontSize: 11, color: Colors.white70, fontWeight: '600' }}>Referral Earnings</Text>
          </View>
          <View style={{ height: 4 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontSize: 24, fontWeight: '900', color: Colors.white }}>{coins}</Text>
            <View style={{ width: 4 }} />
            <Icon name="chevron_right_rounded" color={Colors.white} size={20} />
          </View>
          <View style={{ height: 8 }} />
          <View style={{ flexDirection: 'row' }}>
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                backgroundColor: withAlpha(palette.bg(Colors.black), 0.25),
                borderRadius: 8,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <Text style={{ fontSize: 10 }}>👑 </Text>
              <Text style={{ fontSize: 9.5, fontWeight: '800', color: Colors.white }}>View Benefits</Text>
            </View>
          </View>
        </Pressable>
      </LinearGradient>
    </View>
  );

  // ---- 3. Quick Actions Section ---------------------------------------------
  const actions: Array<{ icon: string; label: string; onTap: () => void }> = [
    { icon: 'add_card_rounded', label: 'Add Money', onTap: () => scrollToKey(addMoneyY) },
    {
      icon: 'local_offer_outlined',
      label: s.totalCashbackEarned > 0 ? `₹${s.totalCashbackEarned.toFixed(0)} Cashback` : 'Cashback',
      onTap: () => {
        ref.read(walletViewModelProvider.notifier).setFilterTab(WalletFilterTab.creditsAndCashback);
        scrollToKey(transactionsY);
      },
    },
    {
      icon: 'undo_rounded',
      label: s.totalRefunded > 0 ? `₹${s.totalRefunded.toFixed(0)} Refunds` : 'Refunds',
      onTap: () => {
        ref.read(walletViewModelProvider.notifier).setFilterTab(WalletFilterTab.refunds);
        scrollToKey(transactionsY);
      },
    },
    { icon: 'group_add_outlined', label: 'Refer & Earn', onTap: () => void router.push(RouteNames.referral) },
  ];

  const quickActionsSection = (
    <View>
      <Text style={{ fontSize: 15, fontWeight: '900', color: ink }}>Quick Actions</Text>
      <View style={{ height: 12 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {actions.map((act) => (
          <Pressable
            key={act.icon}
            onPress={() => {
              Haptics.light();
              act.onTap();
            }}
          >
            <View
              style={[
                {
                  width: 78,
                  paddingVertical: 12,
                  backgroundColor: palette.bg(Colors.white),
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: palette.line('#E2E8F0'),
                  alignItems: 'center',
                },
                boxShadow('#000000', 0.03, 6, 2),
              ]}
            >
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: palette.bg('#F7EBE6'),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name={act.icon} color={AppColors.primary} size={20} />
              </View>
              <View style={{ height: 6 }} />
              <Text
                numberOfLines={2}
                style={{ textAlign: 'center', fontSize: 10.5, fontWeight: '700', color: ink }}
              >
                {act.label}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );

  // ---- 4. Add Money to Wallet Section ---------------------------------------
  const topUpOff = s.topUpUnavailable.length > 0;
  const addMoneySection = (
    <View>
      <Text style={{ fontSize: 15, fontWeight: '900', color: ink }}>Add Money to Wallet</Text>
      <View style={{ height: 12 }} />

      {/* Preset Amount Pills */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {PRESETS.map((item, index) => {
          const isSelected = selectedPresetIndex === index;
          return (
            <Pressable
              key={item.amount}
              onPress={() => {
                Haptics.light();
                setSelectedPresetIndex(index);
                setAmount(item.value.toString());
              }}
            >
              <View
                style={{
                  marginRight: 8,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  backgroundColor: isSelected ? palette.bg('#F7EBE6') : palette.bg(Colors.white),
                  borderRadius: 14,
                  borderWidth: isSelected ? 1.5 : 1,
                  borderColor: isSelected ? AppColors.primary : palette.line('#E2E8F0'),
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '900', color: isSelected ? AppColors.primary : ink }}>
                  {item.amount}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={{ height: 12 }} />

      {/* Custom Amount Input */}
      <View
        style={{
          paddingHorizontal: 14,
          paddingVertical: 4,
          backgroundColor: palette.bg(Colors.white),
          borderRadius: 14,
          borderWidth: 1,
          borderColor: palette.line('#E2E8F0'),
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <Text style={{ fontSize: 16, fontWeight: '900', color: AppColors.primary }}>₹</Text>
        <View style={{ width: 8 }} />
        <TextInput
          value={amount}
          onChangeText={(v) => {
            setAmount(v);
            if (selectedPresetIndex !== -1) setSelectedPresetIndex(-1);
          }}
          keyboardType="number-pad"
          placeholder="Enter amount to top up"
          placeholderTextColor={palette.fg('#94A3B8')}
          style={[
            { flex: 1, paddingVertical: 8, paddingHorizontal: 0, color: ink },
            amount.length === 0
              ? { fontSize: 13, fontWeight: '500' }
              : { fontSize: 15, fontWeight: '800' },
          ]}
        />
      </View>

      <View style={{ height: 12 }} />

      {/* Primary Add Money Button */}
      <Pressable
        onPress={s.isToppingUp || topUpOff ? undefined : () => void handleAddMoney()}
        disabled={s.isToppingUp || topUpOff}
        style={({ pressed }) => ({
          alignSelf: 'stretch',
          height: 48,
          borderRadius: 14,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: s.isToppingUp || topUpOff
            ? withAlpha(theme.colorScheme.onSurface, 0.12)
            : pressed
              ? withAlpha(AppColors.primary, 0.9)
              : AppColors.primary,
        })}
      >
        {s.isToppingUp ? (
          <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="small" color={Colors.white} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="add_rounded" color={Colors.white} size={20} />
            <View style={{ width: 6 }} />
            <Text style={{ fontSize: 15, fontWeight: '800', color: topUpOff ? palette.fg('#64748B') : Colors.white }}>
              {topUpOff ? 'Add Money unavailable' : 'Proceed to Add Money'}
            </Text>
          </View>
        )}
      </Pressable>
      {topUpOff && (
        <View
          style={{
            marginTop: 8,
            flexDirection: 'row',
            alignItems: 'flex-start',
            padding: 10,
            borderRadius: 12,
            backgroundColor: palette.bg(AppColors.primaryTint),
          }}
        >
          <Icon name="info_outline_rounded" size={16} color={AppColors.primary} />
          <Text style={{ flex: 1, marginLeft: 6, fontSize: 12, lineHeight: 17, color: palette.fg('#9A3412') }}>
            {`${s.topUpUnavailable.replace(/\.$/, '')}. Your balance and refunds still work.`}
          </Text>
        </View>
      )}

      <View style={{ height: 14 }} />

      {/* Cashback banner, driven by live admin cashback settings */}
      {s.cashbackSettings?.isEnabled === true && (
        <View
          style={{
            padding: 12,
            backgroundColor: palette.bg('#F8FAFC'),
            borderRadius: 16,
            borderWidth: 1,
            borderColor: palette.line('#E2E8F0'),
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <View
            style={{
              width: 32,
              height: 32,
              backgroundColor: withAlpha(AppColors.primary, 0.12),
              borderRadius: 8,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="local_offer_outlined" color={AppColors.primary} size={18} />
          </View>
          <View style={{ width: 10 }} />
          <Text style={{ flex: 1, fontSize: 12.5, fontWeight: '800', color: AppColors.primary }}>
            {s.cashbackSettings.bannerText}
          </Text>
        </View>
      )}
    </View>
  );

  // ---- 5. Recent Transactions Section with Filter Tabs ----------------------
  const transactions = s.filteredTransactions.slice(0, list.shown).map((t) => {
    const positive = t.isCredit;
    return {
      title: t.description.length > 0 ? t.description : positive ? 'Money added' : 'Payment',
      subtitle: t.status.length > 0 && t.status !== 'Completed' ? `${t.kindLabel} · ${t.status}` : t.kindLabel,
      amount: `${positive ? '+' : '-'} ${rupees(Math.abs(t.amount))}`,
      isPositive: positive,
      date: formatTxDate(t.date),
      icon: t.isRefund ? 'undo_rounded' : positive ? 'account_balance_wallet_rounded' : 'shopping_bag_rounded',
      iconBg: positive ? '#DCFCE7' : '#FEE2E2',
      iconColor: positive ? '#16A34A' : '#EF4444',
    };
  });

  const filterChip = (label: string, tab: WalletFilterTab, currentTab: WalletFilterTab) => {
    const isSelected = tab === currentTab;
    return (
      <Pressable
        onPress={() => {
          Haptics.light();
          ref.read(walletViewModelProvider.notifier).setFilterTab(tab);
        }}
      >
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 6,
            backgroundColor: isSelected ? AppColors.primary : palette.bg(Colors.white),
            borderRadius: 20,
            borderWidth: 1,
            borderColor: isSelected ? AppColors.primary : palette.line('#E2E8F0'),
          }}
        >
          <Text
            style={{
              fontSize: 11.5,
              fontWeight: isSelected ? '800' : '600',
              color: isSelected ? Colors.white : palette.fg('#64748B'),
            }}
          >
            {label}
          </Text>
        </View>
      </Pressable>
    );
  };

  const recentTransactionsSection = (
    <View>
      <Text style={{ fontSize: 15, fontWeight: '900', color: ink }}>Recent Transactions</Text>
      <View style={{ height: 10 }} />

      {/* Filter Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {filterChip('All', WalletFilterTab.all, s.selectedTab)}
        <View style={{ width: 8 }} />
        {filterChip('Credits & Cashback', WalletFilterTab.creditsAndCashback, s.selectedTab)}
        <View style={{ width: 8 }} />
        {filterChip('Refunds', WalletFilterTab.refunds, s.selectedTab)}
      </ScrollView>

      <View style={{ height: 12 }} />

      <View
        style={[
          {
            backgroundColor: palette.bg(Colors.white),
            borderRadius: 20,
            borderWidth: 1,
            borderColor: palette.line('#E2E8F0'),
          },
          boxShadow('#000000', 0.03, 8, 2),
        ]}
      >
        {transactions.length === 0 ? (
          <View style={{ paddingVertical: 36, paddingHorizontal: 16, alignItems: 'center' }}>
            <Icon name="receipt_long_rounded" size={36} color={palette.fg('#94A3B8')} />
            <View style={{ height: 8 }} />
            <Text style={{ textAlign: 'center', fontSize: 13, color: palette.fg('#64748B'), fontWeight: '600' }}>
              {s.status === WalletStatus.loading ? 'Loading transactions…' : (s.errorMessage ?? 'No transactions found.')}
            </Text>
          </View>
        ) : (
          transactions.map((tx, index) => {
            const isLast = index === transactions.length - 1;
            return (
              <View key={index}>
                <View
                  style={{ paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center' }}
                >
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      backgroundColor: tx.iconBg,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name={tx.icon} color={tx.iconColor} size={18} />
                  </View>
                  <View style={{ width: 12 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: ink }}>{tx.title}</Text>
                    <View style={{ height: 1 }} />
                    <Text style={{ fontSize: 10.5, color: palette.fg('#64748B'), fontWeight: '500' }}>{tx.subtitle}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text
                      style={{
                        fontSize: 13.5,
                        fontWeight: '900',
                        color: tx.isPositive ? palette.fg('#16A34A') : ink,
                      }}
                    >
                      {tx.amount}
                    </Text>
                    <View style={{ height: 1 }} />
                    <Text style={{ fontSize: 9.5, color: palette.fg('#64748B'), fontWeight: '500' }}>{tx.date}</Text>
                  </View>
                </View>
                {!isLast && <View style={{ height: 1, marginLeft: 52, backgroundColor: palette.line('#F1F5F9') }} />}
              </View>
            );
          })
        )}
      </View>
    </View>
  );

  // ---- 6. Security & Encryption Banner Box ----------------------------------
  const securityBannerBox = (
    <View
      style={{
        padding: 12,
        backgroundColor: palette.bg('#F0FDF4'),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(AppColors.primary, 0.2),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 17,
          backgroundColor: palette.bg('#DCFCE7'),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="check_circle_outline_rounded" color={palette.fg('#16A34A')} size={18} />
      </View>
      <View style={{ width: 10 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 12, fontWeight: '900', color: ink }}>Your payments are safe and secure</Text>
        <View style={{ height: 1 }} />
        <Text style={{ fontSize: 10.5, color: palette.fg('#64748B'), fontWeight: '500' }}>
          Top-ups are processed securely online
        </Text>
      </View>
      <Pressable onPress={showSecurityModal}>
        <View
          style={{
            paddingHorizontal: 10,
            paddingVertical: 6,
            backgroundColor: palette.bg(Colors.white),
            borderRadius: 10,
            borderWidth: 1.2,
            borderColor: AppColors.primary,
          }}
        >
          <Text style={{ fontSize: 10.5, fontWeight: '900', color: AppColors.primary }}>Learn More</Text>
        </View>
      </Pressable>
    </View>
  );

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#FAFDFF'),
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}
    >
      {/* 1. Top Header Row: Back Button, Title, Transaction History Button */}
      {topHeader}

      <View style={{ flex: 1 }}>
        <AppRefreshIndicator
          onRefresh={async () => {
            await ref.read(walletViewModelProvider.notifier).refresh();
          }}
        >
          <ScrollView
            ref={scrollController}
            alwaysBounceVertical
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 16 }}
            onLayout={(e) => (viewportH.current = e.nativeEvent.layout.height)}
            onContentSizeChange={(_, hgt) => (contentH.current = hgt)}
            onScroll={(e) => {
              scrollY.current = e.nativeEvent.contentOffset.y;
              list.onScroll(e);
            }}
            scrollEventThrottle={32}
          >
            <View style={{ height: 12 }} />

            {/* 2. Hero Wallet Balance Banner Card */}
            {heroWalletCard}

            <View style={{ height: 20 }} />

            {/* 3. Quick Actions Grid */}
            {quickActionsSection}

            <View style={{ height: 24 }} />

            {/* 4. Add Money to Wallet Section */}
            <View onLayout={(e) => (addMoneyY.current = e.nativeEvent.layout.y)}>{addMoneySection}</View>

            <View style={{ height: 24 }} />

            {/* 5. Recent Transactions Section */}
            <View onLayout={(e) => (transactionsY.current = e.nativeEvent.layout.y)}>{recentTransactionsSection}</View>

            <View style={{ height: 20 }} />

            {/* 6. Security & Encryption Banner Box */}
            {securityBannerBox}

            <View style={{ height: 28 }} />
          </ScrollView>
        </AppRefreshIndicator>
      </View>
    </View>
  );
}

function SecuritySheet({ onClose }: { onClose: () => void }) {
  const palette: Palette = usePalette();
  return (
    <View style={{ padding: 24, alignItems: 'center' }}>
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 24,
          backgroundColor: palette.bg('#DCFCE7'),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="verified_user_rounded" color={palette.fg('#16A34A')} size={26} />
      </View>
      <View style={{ height: 16 }} />
      <Text style={{ fontSize: 18, fontWeight: '900', color: palette.fg('#0F172A') }}>Bank-Grade Payment Security</Text>
      <View style={{ height: 10 }} />
      <Text style={{ textAlign: 'center', fontSize: 13, color: palette.fg('#64748B'), lineHeight: 13 * 1.4 }}>
        Wallet top-ups are processed securely online. Your wallet balance can be used at checkout.
      </Text>
      <View style={{ height: 20 }} />
      <Pressable
        onPress={onClose}
        style={{
          alignSelf: 'stretch',
          height: 44,
          borderRadius: 12,
          backgroundColor: AppColors.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: Colors.white, fontWeight: '800', fontSize: 14 }}>Got it</Text>
      </Pressable>
    </View>
  );
}
