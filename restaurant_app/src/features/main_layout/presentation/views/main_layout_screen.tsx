/**
 * Port of main_layout_screen.dart — the bottom-nav shell (go_router's
 * StatefulShellRoute.indexedStack) built on a bottom-tab navigator with the
 * floating pill nav bar drawn over the tab content (`extendBody: true`).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, BackHandler, Easing, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { AppColors } from '../../../../config/theme/app_colors';
import { RouteScreen } from '../../../../config/router/app_router';
import { tokenStorageProvider } from '../../../../core/providers/core_providers';
import { AdminCancelAlert } from '../../../../core/services/admin_cancel_alert';
import { audioServiceProvider } from '../../../../core/services/audio_service';
import { fcmServiceProvider } from '../../../../core/services/fcm_service';
import { orderCancelledProvider } from '../../../../core/services/socket_service';
import { useListen, useProviderRef } from '../../../../core/state/riverpod';
import { BatteryOptimizationDialog } from '../../../../core/widgets/battery_optimization_dialog';
import { ExitAppDialog } from '../../../../core/widgets/exit_app_dialog';
import { Colors } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { hideCurrentSnackBar, showDialog, showSnackBar } from '../../../../ui/overlay';
import { router, tabRoutes, useCurrentPath } from '../../../../ui/router';
import { Text } from '../../../../ui/Text';
import { useKeyboardOpen } from '../../../../core/widgets/floating_nav_clearance';

const Tab = createBottomTabNavigator();

export function MainLayoutScreen() {
  const ref = useProviderRef();
  const mountedRef = useRef(true);

  const showAdminCancels = () => {
    if (mountedRef.current) {
      void AdminCancelAlert.showPending(ref.read(audioServiceProvider));
    }
  };

  // One-time, best-effort — shown once per device regardless of the choice
  // made, so declining doesn't nag the restaurant on every app open.
  const maybeShowBatteryPrompt = async () => {
    const tokenStorage = ref.read(tokenStorageProvider);
    if (await tokenStorage.hasSeenBatteryPrompt) return;
    await tokenStorage.setHasSeenBatteryPrompt();
    if (!mountedRef.current) return;
    await showDialog<void>({ useDefaultContainer: false, builder: () => <BatteryOptimizationDialog /> });
  };

  useEffect(() => {
    mountedRef.current = true;
    const raf = requestAnimationFrame(() => {
      showAdminCancels();
      // New-order alert settings first, then the battery dialog.
      void ref
        .read(fcmServiceProvider)
        .askOrderAlertPermissions()
        .then(() => maybeShowBatteryPrompt());
    });
    // Cancellations queued while the app was closed (see AdminCancelAlert).
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') showAdminCancels();
    });
    return () => {
      mountedRef.current = false;
      cancelAnimationFrame(raf);
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // An order called off elsewhere must not leave the kitchen looking at a
  // detail screen for a job that no longer exists. Pop back to the shell and
  // land on Orders, with the server's own message.
  useListen(orderCancelledProvider, (_previous, next) => {
    const data = next.value as Record<string, any> | undefined;
    if (data == null) return;

    // The admin calling an order off rings until the owner confirms it.
    if (AdminCancelAlert.isAdminCancel(data)) {
      while (router.canPop()) router.pop();
      router.goBranch(0);
      void AdminCancelAlert.queue(data).then(() => showAdminCancels());
      return;
    }

    while (router.canPop()) router.pop();
    router.goBranch(0);
    hideCurrentSnackBar();
    showSnackBar({
      message: (data['message'] ?? 'This order has been cancelled').toString(),
      floating: true,
    });
  });

  const theme = useAppTheme();

  // Second keyboard signal for the bar: adjustResize shrinks this view by the
  // keyboard's height, which also covers inputs whose Keyboard events never
  // reached the bar (Inventory search).
  const tallest = useRef(0);
  const [shrunk, setShrunk] = useState(false);

  return (
    <View
      style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}
      onLayout={(e) => {
        const height = e.nativeEvent.layout.height;
        tallest.current = Math.max(tallest.current, height);
        setShrunk(tallest.current - height > 120);
      }}
    >
      <Tab.Navigator
        backBehavior="none"
        screenOptions={{ headerShown: false, lazy: true }}
        tabBar={(props) => <FloatingNavBar {...props} keyboardUp={shrunk} />}
      >
        {tabRoutes().map((def) => (
          <Tab.Screen key={def.name} name={def.name}>
            {(p) => <RouteScreen route={p.route} def={def} />}
          </Tab.Screen>
        ))}
      </Tab.Navigator>
      <ShellBackHandler />
    </View>
  );
}

/** PopScope(canPop: false): back on another tab goes to Orders; on Orders asks to exit. */
function ShellBackHandler() {
  const focused = useIsFocused();
  const path = useCurrentPath();
  const currentIndex = tabRoutes().findIndex((t) => t.path === path);
  useEffect(() => {
    if (!focused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (currentIndex > 0) {
        // Not on the first tab, so go back to the Orders tab (index 0)
        router.goBranch(0);
      } else {
        // Already on the first tab, show exit confirmation dialog
        void showDialog<boolean>({ useDefaultContainer: false, builder: () => <ExitAppDialog /> }).then(
          (shouldExit) => {
            if (shouldExit ?? false) BackHandler.exitApp();
          },
        );
      }
      return true;
    });
    return () => sub.remove();
  }, [focused, currentIndex]);
  return null;
}

const _items = [
  { icon: 'receipt_long_outlined', activeIcon: 'receipt_long', label: 'Orders' },
  { icon: 'inventory_2_outlined', activeIcon: 'inventory_2', label: 'Inventory' },
  { icon: 'account_balance_wallet_outlined', activeIcon: 'account_balance_wallet', label: 'Payouts' },
  { icon: 'explore_outlined', activeIcon: 'explore', label: 'Explore' },
];

function FloatingNavBar({ state, navigation, keyboardUp }: BottomTabBarProps & { keyboardUp: boolean }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const isDarkMode = theme.isDark;
  const currentIndex = state.index;
  // Hide the floating bar while the keyboard is open, so it never sits on top
  // of the keyboard on any tab screen (e.g. withdraw amount, search fields).
  const keyboardOpen = useKeyboardOpen() || keyboardUp;

  const onItemTapped = (index: number) => {
    const route = state.routes[index];
    // goBranch(index, initialLocation: index == currentIndex): re-tapping the
    // current tab emits tabPress so its screen can reset (scroll to top).
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (index !== currentIndex && !event.defaultPrevented) {
      navigation.navigate(route.name, { location: tabRoutes()[index]?.path });
    }
  };

  if (keyboardOpen) return null;

  return (
    // extendBody: the bar floats over the tab content.
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { top: undefined }]}>
      <View
        style={{
          marginLeft: 24,
          marginRight: 24,
          marginBottom: 10 + insets.bottom,
          paddingHorizontal: 16,
          paddingVertical: 5,
          backgroundColor: isDarkMode ? Colors.white : AppColors.backgroundDark,
          borderRadius: 40,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          shadowColor: '#000',
          shadowOpacity: 0.1,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 10 },
          elevation: 10,
        }}
      >
        {_items.map((item, index) => (
          <NavItem
            key={item.label}
            icon={item.icon}
            activeIcon={item.activeIcon}
            label={item.label}
            isActive={currentIndex === index}
            isDarkMode={isDarkMode}
            onTap={() => onItemTapped(index)}
          />
        ))}
      </View>
    </View>
  );
}

function NavItem({
  icon,
  activeIcon,
  label,
  isActive,
  isDarkMode,
  onTap,
}: {
  icon: string;
  activeIcon: string;
  label: string;
  isActive: boolean;
  isDarkMode: boolean;
  onTap: () => void;
}) {
  const unselectedColor = isDarkMode ? AppColors.backgroundDark : Colors.white;

  // AnimatedContainer(duration: 300ms, curve: easeInOut).
  const t = useRef(new Animated.Value(isActive ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(t, {
      toValue: isActive ? 1 : 0,
      duration: 300,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: false,
    }).start();
  }, [isActive, t]);

  return (
    <Pressable onPress={onTap}>
      <Animated.View
        style={{
          width: t.interpolate({ inputRange: [0, 1], outputRange: [53, 52] }),
          height: 53,
          borderRadius: 26.5,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: t.interpolate({
            inputRange: [0, 1],
            outputRange: ['rgba(230,65,0,0)', AppColors.primary],
          }),
        }}
      >
        <Icon name={isActive ? activeIcon : icon} color={isActive ? Colors.white : unselectedColor} size={24} />
        {!isActive && (
          <>
            <View style={{ height: 4 }} />
            <Text numberOfLines={1} style={{ color: unselectedColor, fontSize: 11, fontWeight: '600' }}>
              {label}
            </Text>
          </>
        )}
      </Animated.View>
    </Pressable>
  );
}
