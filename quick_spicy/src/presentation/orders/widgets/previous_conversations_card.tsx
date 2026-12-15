import React, { useRef, useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { ChatConversation } from '../../../data/models/chat_model';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { ChatArgs } from '../../chat/screens/chat_screen';
import { RouteNames } from '../../navigation/route_names';
import { CollapsibleCard } from './collapsible_card';
import { orderConversationsProvider } from '../viewmodels/order_conversations_viewmodel';

/** Previous support threads for this order; [collapsible] folds them behind a one-line header. */
export function PreviousConversationsCard({
  orderId,
  collapsible = false,
}: {
  orderId: string;
  collapsible?: boolean;
}) {
  const isDark = useAppTheme().isDark;
  const conversations = useWatch(orderConversationsProvider(orderId));
  // `asData?.value`: only a settled data state counts.
  const items: ChatConversation[] = conversations.kind === 'data' ? (conversations.value ?? []) : [];
  if (items.length === 0) return null;

  const cardBg = isDark ? AppColors.surfaceDark : AppColors.surfaceLight;
  const primaryTextColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const secondaryTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const dividerColor = isDark ? AppColors.borderDark : AppColors.dividerLight;

  const rows = items.map((c, i) => (
    <React.Fragment key={c.conversationId || i}>
      {i > 0 && <View style={{ height: 1, backgroundColor: dividerColor }} />}
      <ConversationRow
        conversation={c}
        orderId={orderId}
        textColor={primaryTextColor}
        secondaryColor={secondaryTextColor}
      />
    </React.Fragment>
  ));

  if (collapsible) {
    const unread = items.reduce((n, c) => n + c.unread, 0);
    return (
      <CollapsibleCard
        icon="chat_bubble_outline_rounded"
        title="Conversations"
        summary={items.length === 1 ? '1 thread' : `${items.length} threads`}
        trailing={unread > 0 ? `${unread} new` : undefined}
      >
        {rows}
      </CollapsibleCard>
    );
  }

  return (
    <View>
      {/* Section Header */}
      <View style={{ paddingLeft: 4, paddingBottom: 10 }}>
        <Text style={{ color: secondaryTextColor, fontSize: 13, fontWeight: '700', letterSpacing: 0.8 }}>
          ALL CONVERSATION THREADS
        </Text>
      </View>

      {/* Threads Card Container */}
      <View style={{ width: '100%', backgroundColor: cardBg, paddingHorizontal: 18, paddingVertical: 8 }}>
        {rows}
      </View>
    </View>
  );
}

const MONTHS_FULL = [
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

/** intl `DateFormat('MMMM d, h:mm a')` in local time. */
function stamp(d: Date): string {
  const h = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${MONTHS_FULL[d.getMonth()]} ${d.getDate()}, ${h}:${m} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
}

function ConversationRow({
  conversation,
  orderId,
  textColor,
  secondaryColor,
}: {
  conversation: ChatConversation;
  orderId: string;
  textColor: string;
  secondaryColor: string;
}) {
  const ref = useProviderRef();
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const title =
    conversation.title.length > 0
      ? conversation.title
      : conversation.peerRole === 'ADMIN'
        ? 'Support conversation'
        : 'Chat with delivery partner';

  const open = () => {
    Haptics.light();
    void router
      .push(
        RouteNames.chat,
        new ChatArgs({
          orderId: conversation.orderId ?? orderId,
          peerId: conversation.peerId,
          peerName: conversation.peerRole === 'ADMIN' ? 'Support' : 'Delivery Partner',
          peerRole: conversation.peerRole.length === 0 ? 'ADMIN' : conversation.peerRole,
        }),
      )
      .then(() => {
        // Back from the chat: its messages are read now, so the count goes.
        if (mounted.current) ref.invalidate(orderConversationsProvider(orderId));
      });
  };

  const created = conversation.createdAt;
  const orderNum = conversation.orderId ?? orderId;
  const dateFormatted = created != null ? stamp(created) : '';

  const subtitle = `Order #${orderNum.length > 15 ? orderNum.substring(orderNum.length - 15) : orderNum}${
    dateFormatted.length > 0 ? ` · ${dateFormatted}` : ''
  }`;

  return (
    <Pressable onPress={open}>
      <View style={{ paddingVertical: 14, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: textColor }}>
            {title}
          </Text>
          <View style={{ height: 4 }} />
          <Text numberOfLines={1} style={{ fontSize: 12.5, color: secondaryColor, fontWeight: '400' }}>
            {subtitle}
          </Text>
        </View>
        <View style={{ width: 12 }} />
        {conversation.unread > 0 && (
          <>
            <View
              style={{
                minWidth: 22,
                minHeight: 22,
                paddingHorizontal: 6,
                backgroundColor: '#DC2626',
                borderRadius: 11,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: Colors.white, fontSize: 11, fontWeight: '800' }}>
                {conversation.unread > 99 ? '99+' : `${conversation.unread}`}
              </Text>
            </View>
            <View style={{ width: 6 }} />
          </>
        )}
        <Icon name="chevron_right_rounded" size={22} color={withAlpha(secondaryColor, 0.6)} />
      </View>
    </Pressable>
  );
}
