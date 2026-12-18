import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Swipeable } from 'react-native-gesture-handler';
import { AppColors } from '../../../../config/theme/app_colors';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { ApiException } from '../../../../core/network/api_exception';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { showDialog } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { openNotificationTarget } from '../../../../core/services/fcm_service';
import { NotificationModel } from '../../domain/notification_model';
import { NotificationsState, notificationsControllerProvider } from '../controllers/notifications_controller';
import { AppRefreshIndicator } from '../../../../core/widgets/app_refresh_indicator';

// Material swatches not in the shared Colors table.
const blue100 = '#BBDEFB';
const blue600 = '#1E88E5';
const blue800 = '#1565C0';
const red100 = '#FFCDD2';
const red800 = '#C62828';
const green100 = '#C8E6C9';
const green800 = '#2E7D32';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// DateFormat('d MMM, h:mm a').
function formatDate(d: Date): string {
  const h = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${h}:${mm} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

export function NotificationsScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const isDarkMode = theme.isDark;
  const notificationsAsync = useWatch(notificationsControllerProvider);
  // The list is shared with the badge and loaded once: reload on open so
  // pushes that arrived since then are listed.
  React.useEffect(() => {
    void ref.read(notificationsControllerProvider.notifier).refresh();
  }, [ref]);
  const fg = isDarkMode ? Colors.white : AppColors.textPrimaryLight;

  const confirmClearAll = async () => {
    const confirmed = await showDialog<boolean>({
      builder: (close) => (
        <View>
          <Text style={{ fontSize: 24, color: theme.colorScheme.onSurface }}>Clear all notifications?</Text>
          <View style={{ height: 16 }} />
          <Text style={{ fontSize: 14, color: theme.colorScheme.onSurface }}>
            This removes every notification from your inbox.
          </Text>
          <View style={{ height: 24 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
              <Text style={{ color: theme.colorScheme.primary, fontWeight: '500' }}>Cancel</Text>
            </Pressable>
            <Pressable onPress={() => close(true)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
              <Text style={{ color: AppColors.error, fontWeight: '500' }}>Clear all</Text>
            </Pressable>
          </View>
        </View>
      ),
    });
    if (confirmed === true) {
      await ref.read(notificationsControllerProvider.notifier).dismissAll();
    }
  };

  const buildSummaryCard = (state: NotificationsState) => (
    <View
      style={{
        padding: 20,
        backgroundColor: isDarkMode ? AppColors.backgroundDark : AppColors.surfaceLight,
        borderRadius: 16,
        ...(isDarkMode ? {} : { borderWidth: 1, borderColor: AppColors.surfaceVariantLight }),
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}
    >
      <View>
        <Text style={{ color: isDarkMode ? AppColors.textSecondaryDark : AppColors.textSecondaryLight, fontSize: 14 }}>
          Inbox
        </Text>
        <View style={{ height: 4 }} />
        <Text style={{ color: fg, fontWeight: '700', fontSize: 20 }}>
          {`${state.total} Notification${state.total === 1 ? '' : 's'}`}
        </Text>
      </View>
      <View
        style={{
          paddingHorizontal: 16,
          paddingVertical: 8,
          backgroundColor: isDarkMode ? AppColors.surfaceVariantDark : AppColors.surfaceVariantLight,
          borderRadius: 20,
        }}
      >
        <Text style={{ color: fg, fontWeight: '500', fontSize: 14 }}>{`Unread: ${state.unreadCount}`}</Text>
      </View>
    </View>
  );

  const buildEmptyState = () => {
    const c = isDarkMode ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
    return (
      <View style={{ paddingVertical: 64, alignItems: 'center' }}>
        <Icon name="notifications_none" size={48} color={c} />
        <View style={{ height: 12 }} />
        <Text style={{ color: c, fontSize: 14 }}>No notifications yet</Text>
      </View>
    );
  };

  const buildNotificationList = (items: NotificationModel[]) => (
    <View style={{ paddingHorizontal: 16 }}>
      {items.map((notification) => (
        <React.Fragment key={notification.id}>
          <NotificationCard notification={notification} isDarkMode={isDarkMode} />
          <View style={{ height: 12 }} />
        </React.Fragment>
      ))}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      <View style={{ paddingTop: insets.top, backgroundColor: theme.appBar.backgroundColor }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable onPress={() => router.pop()} style={{ width: 48, height: 48, marginLeft: 4, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="arrow_back" color={fg} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={[theme.appBar.titleStyle, { color: fg, fontWeight: '700' }]}>Notifications</Text>
          </View>
          <Pressable
            onPress={() => void ref.read(notificationsControllerProvider.notifier).refresh()}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="refresh" color={fg} />
          </Pressable>
          <View style={{ width: 8 }} />
        </View>
      </View>
      {notificationsAsync.when({
        loading: () => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="large" color={theme.colorScheme.primary} />
          </View>
        ),
        error: (error) => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ padding: 24 }}>
              <Text style={{ textAlign: 'center' }}>
                {error instanceof ApiException ? error.message : 'Failed to load notifications.'}
              </Text>
            </View>
          </View>
        ),
        data: (state) => (
          <AppRefreshIndicator
            onRefresh={() => ref.read(notificationsControllerProvider.notifier).refresh()}
            child={
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: insets.bottom }}>
                <View style={{ padding: 16 }}>{buildSummaryCard(state)}</View>
                {state.items.length > 0 && (
                  <View style={{ paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'flex-end' }}>
                    <Pressable onPress={() => void confirmClearAll()} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
                      <Text style={{ color: AppColors.error, fontWeight: '700', fontSize: 14 }}>Clear all</Text>
                    </Pressable>
                  </View>
                )}
                {state.items.length === 0 ? buildEmptyState() : buildNotificationList(state.items)}
                {state.items.length > 0 && state.items.length < state.total && (
                  <Pressable
                    onPress={() => void ref.read(notificationsControllerProvider.notifier).loadMore()}
                    style={{ alignItems: 'center', paddingVertical: 14 }}
                  >
                    <Text style={{ color: AppColors.primary, fontWeight: '700', fontSize: 14 }}>Load more</Text>
                  </Pressable>
                )}
              </ScrollView>
            }
          />
        ),
      })}
    </View>
  );
}

function NotificationCard({ notification, isDarkMode }: { notification: NotificationModel; isDarkMode: boolean }) {
  const ref = useProviderRef();

  let icon: string;
  let iconColor: string;
  let tagColor: string;
  let tagTextColor: string;
  switch (notification.source) {
    case 'FSSAI_EXPIRY':
      icon = 'warning_amber_rounded';
      iconColor = AppColors.error;
      tagColor = red100;
      tagTextColor = red800;
      break;
    case 'SUPPORT_RESPONSE':
      icon = 'support_agent_outlined';
      iconColor = AppColors.success;
      tagColor = green100;
      tagTextColor = green800;
      break;
    case 'ORDER_EVENT':
      icon = 'shopping_bag_outlined';
      iconColor = AppColors.primary;
      tagColor = '#FFE0D2';
      tagTextColor = '#B33200';
      break;
    case 'ADMIN_BROADCAST':
    default:
      icon = 'campaign_outlined';
      iconColor = blue600;
      tagColor = blue100;
      tagTextColor = blue800;
  }

  const isRead = notification.isRead;
  const cardColor = isDarkMode
    ? isRead
      ? AppColors.surfaceDark
      : AppColors.surfaceVariantDark
    : isRead
      ? AppColors.surfaceLight
      : '#F8F9FF';
  const borderColor = isDarkMode
    ? isRead
      ? AppColors.surfaceVariantDark
      : withAlpha(AppColors.primary, 0.4)
    : isRead
      ? AppColors.surfaceVariantLight
      : withAlpha(Colors.blue, 0.2);
  const textColor = isDarkMode ? Colors.white : AppColors.textPrimaryLight;
  const secondaryTextColor = isDarkMode ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  const dismiss = () => void ref.read(notificationsControllerProvider.notifier).dismiss(notification.id);

  return (
    <Swipeable
      // Dismissible(direction: endToStart): swiping left past the threshold removes it.
      renderRightActions={() => (
        <View
          style={{
            flex: 1,
            alignItems: 'flex-end',
            justifyContent: 'center',
            paddingHorizontal: 20,
            backgroundColor: AppColors.error,
            borderRadius: 16,
          }}
        >
          <Icon name="delete_outline" color={Colors.white} />
        </View>
      )}
      overshootRight={true}
      onSwipeableOpen={(direction) => {
        if (direction === 'right') dismiss();
      }}
    >
      <Pressable
        onPress={() => {
          void ref.read(notificationsControllerProvider.notifier).markRead(notification.id);
          openNotificationTarget(ref, notification.routeData, { fromInbox: true });
        }}
        style={{ padding: 16, backgroundColor: cardColor, borderRadius: 16, borderWidth: 1, borderColor }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name={icon} size={20} color={iconColor} />
            <View style={{ width: 8 }} />
            <View style={{ paddingHorizontal: 10, paddingVertical: 4, backgroundColor: tagColor, borderRadius: 12 }}>
              <Text style={{ color: tagTextColor, fontWeight: '700', fontSize: 12 }}>{notification.tag}</Text>
            </View>
          </View>
          <Pressable onPress={dismiss} hitSlop={8}>
            <Icon name="close" size={18} color={secondaryTextColor} />
          </Pressable>
        </View>
        <View style={{ height: 12 }} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          {!isRead && (
            <>
              <View style={{ paddingTop: 5 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: AppColors.primary }} />
              </View>
              <View style={{ width: 6 }} />
            </>
          )}
          <Text style={{ flex: 1, color: textColor, fontWeight: '700', fontSize: 16 }}>{notification.title}</Text>
        </View>
        <View style={{ height: 6 }} />
        <Text style={{ color: secondaryTextColor, fontSize: 13, lineHeight: 13 * 1.4 }}>{notification.message}</Text>
        <View style={{ height: 12 }} />
        <Text style={{ color: secondaryTextColor, fontSize: 12 }}>{formatDate(notification.createdAt)}</Text>
      </Pressable>
    </Swipeable>
  );
}
