import React from 'react';
import { View } from 'react-native';
import { Text } from '../../../ui/Text';
import { StreamProvider, useWatch } from '../../../core/state/riverpod';
import { chatRemoteDataSourceProvider } from '../../../di/chat_providers';
import { Colors } from '../../branding/app_colors';

/**
 * Unread messages in an order's chat with one party (orderId + peerRole),
 * re-checked every few seconds while it is on screen. Opening the chat marks
 * them read on the server.
 */
export const chatUnreadProvider = StreamProvider.autoDispose.family<number, { orderId: string; peerRole: string }>(
  (ref, key) => {
    const remote = ref.read(chatRemoteDataSourceProvider);
    let alive = true;
    ref.onDispose(() => {
      alive = false;
    });
    return (async function* () {
      while (alive) {
        try {
          const list = await remote.getConversations({ orderId: key.orderId });
          yield list
            .filter((c) => c.orderId === key.orderId && c.peerRole.toUpperCase() === key.peerRole)
            .reduce((sum, c) => sum + c.unread, 0);
        } catch {
          // Keep the last count; try again shortly.
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 5000));
      }
    })();
  },
);

export interface ChatUnreadBadgeProps {
  orderId: string;
  peerRole: string;
  child?: React.ReactNode;
  children?: React.ReactNode;
}

/** [child] with a red unread count in its top-right corner. */
export function ChatUnreadBadge({ orderId, peerRole, child, children }: ChatUnreadBadgeProps) {
  const count = useWatch(chatUnreadProvider({ orderId, peerRole })).value ?? 0;
  return (
    <View>
      {child ?? children}
      {count > 0 && (
        <View
          style={{
            position: 'absolute',
            top: -5,
            right: -5,
            minWidth: 18,
            minHeight: 18,
            paddingHorizontal: 4,
            backgroundColor: '#DC2626',
            borderRadius: 9,
            borderWidth: 1.5,
            borderColor: Colors.white,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: Colors.white, fontSize: 10, fontWeight: '800' }}>{count > 99 ? '99+' : `${count}`}</Text>
        </View>
      )}
    </View>
  );
}
