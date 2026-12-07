import React from 'react';
import { View } from 'react-native';

import { StreamProvider, useWatch } from '../../../../core/state/riverpod';
import { Colors } from '../../../../presentation/branding/app_colors';
import { Text } from '../../../../ui/Text';
import { chatRepositoryProvider } from '../../data/chat_repository';

/**
 * Unread chat messages on one order, re-checked every few seconds while
 * something shows it. The server counts them per conversation; opening the
 * chat marks them read.
 */
export const chatUnreadProvider = StreamProvider.autoDispose.family<number, string>((ref, orderId) => {
  const repo = ref.read(chatRepositoryProvider);
  let active = true;
  ref.onDispose(() => {
    active = false;
  });
  return (async function* () {
    while (active) {
      const result = await repo.getConversations();
      const count = result.when<number | null>({
        success: (list) => list.filter((c) => c.orderId === orderId).reduce((sum, c) => sum + c.unread, 0),
        failure: () => null,
      });
      if (count != null && active) yield count;
      await new Promise((r) => setTimeout(r, 5000));
    }
  })();
});

export interface ChatUnreadBadgeProps {
  orderId: string;
  child: React.ReactNode;
}

/**
 * [child] with a red count in its top-right corner when the order's chat
 * has unread messages.
 */
export function ChatUnreadBadge({ orderId, child }: ChatUnreadBadgeProps) {
  const count = useWatch(chatUnreadProvider(orderId)).value ?? 0;
  return (
    <View>
      {child}
      {count > 0 && (
        <View
          style={{
            position: 'absolute',
            top: -4,
            right: -6,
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
