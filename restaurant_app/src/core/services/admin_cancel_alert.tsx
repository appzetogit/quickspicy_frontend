import React from 'react';
import { AppState, Pressable, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { AppColors } from '../../config/theme/app_colors';
import { Colors } from '../../presentation/branding/app_colors';
import { useAppTheme } from '../../presentation/branding/app_theme';
import { Icon } from '../../ui/Icon';
import { showDialog } from '../../ui/overlay';
import { Text } from '../../ui/Text';
import type { AudioService } from './audio_service';
import { LocalNotificationService } from './local_notification_service';
import { NewOrderOverlayBridge } from './new_order_overlay_bridge';

type Entry = Record<string, string>;

/**
 * An order the admin cancelled: rings and waits for the owner to confirm.
 *
 * Orders are queued in AsyncStorage, by this class when the app is open and
 * by the native AdminCancelAlert when it is closed, so the confirmation shows
 * whichever way the app comes up.
 */
export class AdminCancelAlert {
  private constructor() {}

  private static readonly _key = 'pending_admin_cancels';

  /** The native alert's notification id (AdminCancelAlert.kt). */
  private static readonly _notificationId = 7301;
  private static _showing = false;

  /**
   * Confirmed this session: the same cancel often arrives on the socket and
   * as a push, and the late copy must not ring a second time.
   */
  private static readonly _confirmed = new Set<string>();

  static isAdminCancel(data: Record<string, any>): boolean {
    const s = data['orderStatus'] ?? data['status'];
    return s != null && String(s) === 'cancelled_by_admin';
  }

  static async queue(data: Record<string, any>): Promise<void> {
    const raw = data['orderMongoId'] ?? data['orderId'] ?? data['_id'];
    const orderId = raw == null ? '' : String(raw);
    if (orderId.length === 0 || AdminCancelAlert._confirmed.has(orderId)) return;
    const list = await AdminCancelAlert._read();
    if (list.some((e) => e['orderId'] === orderId)) return;
    list.push({
      orderId,
      display: String(data['orderDisplayId'] ?? data['order_id'] ?? data['orderNumber'] ?? orderId),
      reason: String(data['cancellationReason'] ?? data['reason'] ?? ''),
    });
    await AsyncStorage.setItem(AdminCancelAlert._key, JSON.stringify(list));
  }

  /**
   * Rings and shows every queued cancellation, one after another, until
   * each is confirmed.
   */
  static async showPending(audio: AudioService): Promise<void> {
    if (AdminCancelAlert._showing) return;
    // Only on screen. In the background the socket still delivers the
    // cancellation, and running here took down the native alarm (which rings
    // from the notification) while this player cannot sound from the
    // background — so nothing rang. The resume hook shows it once opened.
    if (AppState.currentState !== 'active') {
      return;
    }
    AdminCancelAlert._showing = true;
    try {
      while (true) {
        const list = await AdminCancelAlert._read();
        if (list.length === 0) break;
        const entry = list[0];
        // The app's own ring takes over from the native card and alarm.
        await NewOrderOverlayBridge.dismissCancelAlert();
        await LocalNotificationService.instance.cancelId(AdminCancelAlert._notificationId);
        await audio.playCancelAlarm();
        // RN: barrierDismissible: false also swallows the back button, as
        // PopScope(canPop: false) did.
        await showDialog<void>({
          barrierDismissible: false,
          useDefaultContainer: false,
          builder: (close) => <_AdminCancelDialog entry={entry} onOk={() => close()} />,
        });
        await audio.stopCancelAlarm();
        AdminCancelAlert._confirmed.add(entry['orderId'] ?? '');
        const remaining = (await AdminCancelAlert._read()).filter((e) => e['orderId'] !== entry['orderId']);
        await AsyncStorage.setItem(AdminCancelAlert._key, JSON.stringify(remaining));
      }
    } finally {
      AdminCancelAlert._showing = false;
    }
  }

  private static async _read(): Promise<Entry[]> {
    try {
      const decoded = JSON.parse((await AsyncStorage.getItem(AdminCancelAlert._key)) ?? '[]');
      if (!Array.isArray(decoded)) return [];
      return decoded
        .filter((e): e is Record<string, unknown> => e != null && typeof e === 'object' && !Array.isArray(e))
        .map((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [String(k), String(v)])));
    } catch {
      return [];
    }
  }
}

/** Material 3 AlertDialog with an icon, title, content and one full-width action. */
function _AdminCancelDialog({ entry, onOk }: { entry: Entry; onOk: () => void }) {
  const theme = useAppTheme();
  const reason = entry['reason'] ?? '';
  return (
    <View
      style={{
        marginHorizontal: 40,
        minWidth: 280,
        maxWidth: 560,
        alignSelf: 'center',
        borderRadius: 28,
        padding: 24,
        backgroundColor: theme.colorScheme.surface,
        elevation: 6,
      }}
    >
      <View style={{ alignItems: 'center', paddingBottom: 16 }}>
        <Icon name="cancel" color={AppColors.error} size={48} />
      </View>
      <Text style={[theme.textTheme.headlineSmall, { textAlign: 'center', paddingBottom: 16 }]}>
        Order cancelled by admin
      </Text>
      <Text style={[theme.textTheme.bodyMedium, { textAlign: 'center' }]}>
        {`Order #${entry['display']} has been cancelled by the admin. ` +
          'Please stop preparing it.' +
          (reason.length > 0 ? `\n\nReason: ${reason}` : '')}
      </Text>
      <View style={{ paddingTop: 24 }}>
        <Pressable
          onPress={onOk}
          style={{
            width: '100%',
            height: 40,
            borderRadius: 20,
            backgroundColor: AppColors.error,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 24,
            elevation: 1,
          }}
        >
          <Text style={{ color: Colors.white, fontSize: 14, fontWeight: '500' }}>OK, got it</Text>
        </Pressable>
      </View>
    </View>
  );
}
