import React from 'react';
import { View } from 'react-native';
import { StreamProvider, useWatch } from '../../../../core/state/riverpod';
import { Text } from '../../../../ui/Text';
import { Colors } from '../../../../presentation/branding/app_colors';
import { chatRepositoryProvider } from '../../data/chat_repository';

/**
 * Unread messages across an order's chats, re-checked every few seconds
 * while shown. Opening the chat marks them read on the server.
 */
export const chatUnreadProvider = StreamProvider.autoDispose.family<number, string>((ref, orderId) => {
  const repo = ref.read(chatRepositoryProvider);
  // RN: ends the loop on dispose even while requests keep failing (a
  // generator's return() only lands at its next yield).
  let disposed = false;
  ref.onDispose(() => {
    disposed = true;
  });
  return (async function* () {
    while (!disposed) {
      try {
        const list = await repo.getConversations({ orderId });
        yield list.filter((c) => c.orderId === orderId).reduce((sum, c) => sum + c.unread, 0);
      } catch {
        // Keep the last count; try again shortly.
      }
      await new Promise<void>((r) => setTimeout(r, 5000));
    }
  })();
});

export interface ChatUnreadBadgeProps {
  orderId: string;
  child: React.ReactNode;
}

/** [child] with a red unread count in its top-right corner. */
export function ChatUnreadBadge({ orderId, child }: ChatUnreadBadgeProps) {
  const count = useWatch(chatUnreadProvider(orderId)).value ?? 0;
  return (
    <View style={{ overflow: 'visible' }}>
      {child}
      {count > 0 ? (
        <View
          style={{
            position: 'absolute',
            top: -6,
            right: -6,
            minWidth: 20,
            minHeight: 20,
            paddingHorizontal: 5,
            backgroundColor: '#DC2626',
            borderRadius: 10,
            borderWidth: 1.5,
            borderColor: Colors.white,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: Colors.white, fontSize: 11, fontWeight: '800' }}>
            {count > 99 ? '99+' : `${count}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
