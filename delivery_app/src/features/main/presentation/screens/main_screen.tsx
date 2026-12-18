import React, { useRef, useState } from 'react';
import { BackHandler, Pressable, View } from 'react-native';

import { Notifier, NotifierProvider, useListen, useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { HapticService } from '../../../../core/services/haptic_service';
import { orderStatusUpdateProvider } from '../../../../core/services/socket_service';
import { AppColors } from '../../../../core/theme/app_colors';
import { FeedScreen } from '../../../feed/presentation/screens/feed_screen';
import { EarningsScreen } from '../../../earnings/presentation/screens/earnings_screen';
import { ProfileScreen } from '../../../profile/presentation/screens/profile_screen';
import { unreadNotificationsProvider } from '../../../notifications/application/unread_notifications_controller';
import { PocketScreen } from '../../../pocket/presentation/screens/pocket_screen';
import { authControllerProvider } from '../../../auth/application/auth_controller';
import { AuthUnauthenticated } from '../../../auth/application/auth_state';
import { CustomBottomNavBar } from '../widgets/custom_bottom_nav_bar';
import { Colors } from '../../../../presentation/branding/app_colors';
import { useIsDarkMode } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { hideCurrentSnackBar, showDialog, showSnackBar } from '../../../../ui/overlay';
import { usePopScope } from '../../../../ui/pop_scope';
import { router } from '../../../../ui/router';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Text } from '../../../../ui/Text';

export class MainTabIndexNotifier extends Notifier<number> {
  build(): number {
    // The tab outlives a session: without this, logging out from Profile
    // and back in lands on Profile instead of Home.
    this.ref.listen(authControllerProvider, (_prev, next) => {
      if (next instanceof AuthUnauthenticated) this.state = 0;
    });
    return 0;
  }

  setIndex(index: number): void {
    this.state = index;
  }
}

export const mainTabIndexProvider = NotifierProvider<MainTabIndexNotifier, number>(() => new MainTabIndexNotifier());

/**
 * Index 2 is the raised "New Order" CTA, not a destination — offers arrive
 * as a full-screen alert from IncomingOrderController, so there is no
 * separate screen behind it. [_resolveIndex] folds it back onto Home.
 */
const _screens: Array<() => React.ReactElement> = [
  () => <FeedScreen />,
  () => <EarningsScreen />,
  // Wallet replaced Notifications here. Notifications stay one tap away on
  // the bell in Home, Earnings and Profile, each with its unread count.
  () => <PocketScreen />,
  () => <ProfileScreen />,
];

/** Nav slot (0-4, with 2 as the CTA) to screen index (0-3). */
function _resolveIndex(navIndex: number): number {
  switch (navIndex) {
    case 0:
    case 2:
      return 0;
    case 1:
      return 1;
    case 3:
      return 2;
    default:
      return 3;
  }
}

function ExitAppDialog({ close }: { close: (v?: boolean) => void }) {
  const isDarkMode = useIsDarkMode();
  return (
    <View
      style={{
        marginHorizontal: 40,
        borderRadius: r(28),
        backgroundColor: isDarkMode ? AppColors.darkSurface : AppColors.lightSurface,
        elevation: 8,
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
      }}
    >
      <View
        style={{
          paddingLeft: w(24),
          paddingTop: h(24),
          paddingRight: w(24),
          paddingBottom: h(20),
          alignItems: 'center',
        }}
      >
        {/* Top Warning Icon */}
        <View style={{ padding: r(16), backgroundColor: AppColors.errorBg, borderRadius: 999 }}>
          <Icon name="power_settings_new_rounded" color={AppColors.error} size={sp(32)} />
        </View>
        <View style={{ height: h(16) }} />

        {/* Title */}
        <Text
          style={{
            fontWeight: '900',
            fontSize: sp(20),
            color: isDarkMode ? Colors.white : Colors.black87,
          }}
        >
          Exit App?
        </Text>
        <View style={{ height: h(8) }} />

        {/* Description */}
        <Text
          style={{
            textAlign: 'center',
            fontSize: sp(13),
            color: isDarkMode ? Colors.grey400 : Colors.grey600,
            lineHeight: sp(13) * 1.4,
          }}
        >
          Are you sure you want to exit the delivery application?
        </Text>
        <View style={{ height: h(24) }} />

        {/* Action Buttons */}
        <View style={{ flexDirection: 'row', alignSelf: 'stretch' }}>
          <View style={{ flex: 1 }}>
            <Pressable
              onPress={() => {
                HapticService.light();
                close(false);
              }}
              style={{
                height: h(48),
                borderWidth: 1.5,
                borderColor: isDarkMode ? Colors.white24 : Colors.grey300,
                borderRadius: r(16),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  fontWeight: 'bold',
                  fontSize: sp(15),
                  color: isDarkMode ? Colors.white : Colors.black87,
                }}
              >
                Cancel
              </Text>
            </Pressable>
          </View>
          <View style={{ width: w(12) }} />
          <View style={{ flex: 1 }}>
            <Pressable
              onPress={() => {
                HapticService.medium();
                close(true);
              }}
              style={{
                height: h(48),
                backgroundColor: AppColors.error,
                borderRadius: r(16),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontWeight: 'bold', fontSize: sp(15), color: Colors.white }}>Exit</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

function _showExitAppDialog(): Promise<boolean | undefined> {
  return showDialog<boolean>({
    barrierDismissible: true,
    useDefaultContainer: false,
    builder: (close) => <ExitAppDialog close={close} />,
  });
}

export function MainScreen() {
  const currentIndex = useWatch(mainTabIndexProvider);
  const ref = useProviderRef();

  // An order called off elsewhere — by support from the admin panel, or by
  // the customer — must not leave the rider on a delivery screen for a job
  // that no longer exists. Send them back to the home tab with the server's
  // own message. Delivery screens are pushed above this shell, so the stack
  // is popped back to it first.
  useListen(orderStatusUpdateProvider, (_previous, next) => {
    const data = next.value;
    if (data == null) return;
    const status = String(data['orderStatus'] ?? data['status'] ?? '');
    if (!status.includes('cancel')) return;

    ref.read(mainTabIndexProvider.notifier).setIndex(0);
    router.popUntil(() => !router.canPop());
    hideCurrentSnackBar();
    showSnackBar({
      message: String(data['message'] ?? 'This order has been cancelled'),
      floating: true,
    });
  });

  usePopScope({
    canPop: false,
    onPopInvoked: (didPop) => {
      if (didPop) return;

      if (currentIndex !== 0) {
        // If on Wallet, History, or Profile screen, navigate directly back to Home/Orders tab
        HapticService.light();
        ref.read(mainTabIndexProvider.notifier).setIndex(0);
      } else {
        // If already on Home/Orders tab, show Exit App confirmation popup
        void _showExitAppDialog().then((shouldExit) => {
          if (shouldExit === true) {
            BackHandler.exitApp();
          }
        });
      }
    },
  });

  const active = _resolveIndex(currentIndex);

  // Second keyboard signal for the bar. adjustResize shrinks this view by the
  // keyboard's height; that also catches fields the Keyboard events missed
  // (the autofocused type-DELETE field in Profile → Delete account).
  const tallest = useRef(0);
  const [shrunk, setShrunk] = useState(false);
  const onRootLayout = (height: number) => {
    tallest.current = Math.max(tallest.current, height);
    setShrunk(tallest.current - height > 120);
  };

  return (
    <View style={{ flex: 1 }} onLayout={(e) => onRootLayout(e.nativeEvent.layout.height)}>
      {/* IndexedStack: every tab stays mounted, only the active one shows. */}
      <View style={{ flex: 1 }}>
        {_screens.map((build, i) => (
          <View key={i} style={{ flex: 1, display: i === active ? 'flex' : 'none' }}>
            {build()}
          </View>
        ))}
      </View>
      <CustomBottomNavBar
        currentIndex={currentIndex}
        keyboardUp={shrunk}
        onTap={(index) => {
          // The CTA is not its own destination; land on Home instead of
          // leaving the bar in a selected-but-empty state.
          ref.read(mainTabIndexProvider.notifier).setIndex(index === 2 ? 0 : index);
          if (index === 3) {
            // Opening the inbox is what clears the badge.
            void ref.read(unreadNotificationsProvider.notifier).refresh();
          }
        }}
      />
    </View>
  );
}
