import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { useListen, useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { ChatMessage } from '../../../data/models/chat_model';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { SkeletonChatList } from '../../common_widgets/skeleton_loading';
import { orderConversationsProvider } from '../../orders/viewmodels/order_conversations_viewmodel';
import { chatViewModelProvider, currentUserIdProvider, type ChatState, type ChatTarget } from '../viewmodels/chat_viewmodel';

/**
 * Everything the chat screen needs to identify the thread and label the app
 * bar — passed via the router's `extra` (no path params needed).
 */
export class ChatArgs {
  readonly orderId: string;
  readonly peerId: string | null;
  readonly peerName: string;
  readonly peerRole: string;

  constructor(p: { orderId: string; peerId?: string | null; peerName: string; peerRole?: string }) {
    this.orderId = p.orderId;
    this.peerId = p.peerId ?? null;
    this.peerName = p.peerName;
    this.peerRole = p.peerRole ?? 'DELIVERY_PARTNER';
  }
}

export function ChatScreen({ args }: { args: ChatArgs }) {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondary = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const bg = isDark ? AppColors.backgroundDark : AppColors.backgroundLight;

  const target: ChatTarget = useMemo(
    () => ({ peerRole: args.peerRole, peerId: args.peerId, orderId: args.orderId.length === 0 ? null : args.orderId }),
    [args.peerRole, args.peerId, args.orderId],
  );
  const provider = chatViewModelProvider(target);

  const myId = useWatch(currentUserIdProvider) ?? '';
  const state = useWatch(provider);

  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [showNewMessagesIndicator, setShowNewMessagesIndicator] = useState(false);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const scrollMetrics = useRef({ offset: 0, contentHeight: 0, viewport: 0 });
  const mounted = useRef(true);

  const isNearBottom = () => {
    const m = scrollMetrics.current;
    if (m.viewport === 0) return true;
    const maxScroll = Math.max(0, m.contentHeight - m.viewport);
    return maxScroll - m.offset <= 120.0;
  };

  useEffect(() => {
    mounted.current = true;
    /** Held for cleanup, where the provider may no longer be read. */
    const chat = ref.read(provider.notifier);
    // Live updates while this screen is open, even with the socket down.
    chat.startPolling();
    chat.syncSoon();
    // The order page underneath lists this order's chats; refetch it so the
    // thread is there to reopen once the customer goes back.
    const orderId = args.orderId;
    if (orderId.length > 0) {
      void Promise.resolve().then(() => ref.invalidate(orderConversationsProvider(orderId)));
    }
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void ref.read(provider.notifier).resumeChat();
        chat.syncSoon();
      }
    });
    return () => {
      mounted.current = false;
      chat.stopPolling();
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider]);

  const scrollToBottom = () => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  };

  useListen(provider, (previous: ChatState | undefined, next: ChatState) => {
    if (previous == null || next.messages.length === previous.messages.length) return;
    const isLastMessageMine = next.messages.length > 0 && next.messages[next.messages.length - 1].senderId === myId;
    if (isLastMessageMine || isNearBottom()) {
      scrollToBottom();
      setShowNewMessagesIndicator(false);
    } else {
      setShowNewMessagesIndicator(true);
    }
  });

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    scrollMetrics.current = { offset: contentOffset.y, contentHeight: contentSize.height, viewport: layoutMeasurement.height };
    if (isNearBottom() && showNewMessagesIndicator) setShowNewMessagesIndicator(false);
  };

  const onNewMessagesTap = () => {
    scrollToBottom();
    setShowNewMessagesIndicator(false);
  };

  const send = async () => {
    if (text.trim().length === 0) return;
    const toSend = text;
    setText('');
    Haptics.light();
    const error = await ref.read(provider.notifier).sendMessage(toSend);
    if (!mounted.current) return;
    if (error != null) AppSnackbar.error(error);
    else scrollToBottom();
  };

  const body = () => {
    if (state.isLoading) return <SkeletonChatList />;
    if (state.error != null && state.messages.length === 0) {
      return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="error_outline_rounded" size={40} color={secondary} />
          <View style={{ height: 12 }} />
          <Text style={{ color: secondary, textAlign: 'center' }}>{state.error}</Text>
          <View style={{ height: 12 }} />
          <Pressable
            onPress={() => void ref.read(provider.notifier).retry()}
            style={{ paddingHorizontal: 12, height: 40, justifyContent: 'center' }}
          >
            <Text style={{ color: theme.colorScheme.primary, fontSize: 14, fontWeight: '500' }}>Retry</Text>
          </Pressable>
        </View>
      );
    }
    if (state.messages.length === 0) {
      return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: secondary, fontSize: 14 }}>Say hello 👋</Text>
        </View>
      );
    }
    return (
      <FlatList
        ref={listRef}
        data={state.messages}
        keyExtractor={(m, i) => (m.id.length > 0 ? m.id : `i${i}`)}
        contentContainerStyle={{ padding: 16 }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onLayout={(e) => (scrollMetrics.current.viewport = e.nativeEvent.layout.height)}
        onContentSizeChange={(_, hgt) => (scrollMetrics.current.contentHeight = hgt)}
        renderItem={({ item: message }) => {
          const mine = message.senderId === myId;
          return (
            <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
              <View
                style={[
                  {
                    marginBottom: 10,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    maxWidth: screenWidth * 0.72,
                    backgroundColor: mine ? AppColors.primary : isDark ? AppColors.cardDark : Colors.white,
                    borderTopLeftRadius: 16,
                    borderTopRightRadius: 16,
                    borderBottomLeftRadius: mine ? 16 : 4,
                    borderBottomRightRadius: mine ? 4 : 16,
                  },
                  !(mine || isDark) && {
                    shadowColor: '#000',
                    shadowOpacity: 0.078,
                    shadowRadius: 4,
                    shadowOffset: { width: 0, height: 2 },
                    elevation: 2,
                  },
                ]}
              >
                <Text style={{ color: mine ? Colors.white : textColor, fontSize: 14 }}>{message.text}</Text>
              </View>
            </View>
          );
        }}
      />
    );
  };

  const composer = (
    <View
      style={{
        paddingLeft: 12,
        paddingTop: 10,
        paddingRight: 12,
        paddingBottom: 10,
        backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
        borderTopWidth: 1,
        borderTopColor: isDark ? AppColors.borderDark : palette.line(AppColors.borderLight),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <TextInput
        value={text}
        onChangeText={(v) => {
          setText(v);
          ref.read(provider.notifier).notifyTyping();
        }}
        onSubmitEditing={() => void send()}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="Message..."
        style={{
          flex: 1,
          color: textColor,
          backgroundColor: isDark ? AppColors.cardDark : palette.bg(AppColors.secondarySurfaceLight),
          paddingHorizontal: 16,
          paddingVertical: 10,
          // The decoration only overrides `border`; the theme's enabled /
          // focused borders (radius 18) still apply.
          borderRadius: 18,
          borderWidth: focused ? 1.5 : 1,
          borderColor: focused ? theme.input.focusedBorderColor : theme.input.borderColor,
        }}
      />
      <View style={{ width: 8 }} />
      <Pressable disabled={state.isSending} onPress={() => void send()} style={{ borderRadius: 24 }}>
        <View
          style={{
            width: 46,
            height: 46,
            borderRadius: 23,
            backgroundColor: AppColors.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {state.isSending ? (
            <View style={{ padding: 13 }}>
              <ActivityIndicator size="small" color={Colors.white} />
            </View>
          ) : (
            <Icon name="send_rounded" color={Colors.white} size={20} />
          )}
        </View>
      </Pressable>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      {/* AppBar */}
      <View style={{ backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white), paddingTop: insets.top }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={() => {
              if (router.canPop()) router.pop();
            }}
            style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back_rounded" color={textColor} size={24} />
          </Pressable>
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Text numberOfLines={1} style={{ color: textColor, fontSize: 16, fontWeight: '700' }}>
              {args.peerName}
            </Text>
            {state.peerTyping && (
              <Text style={{ color: AppColors.primary, fontSize: 11.5, fontWeight: '600' }}>typing…</Text>
            )}
          </View>
        </View>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1, paddingBottom: insets.bottom }}>
          <View style={{ flex: 1 }}>{body()}</View>
          {composer}
          {showNewMessagesIndicator && (
            <View style={{ position: 'absolute', bottom: 80 + insets.bottom, left: 0, right: 0, alignItems: 'center' }}>
              <Pressable onPress={onNewMessagesTap}>
                <View
                  style={{
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    backgroundColor: AppColors.primary,
                    borderRadius: 20,
                    flexDirection: 'row',
                    alignItems: 'center',
                    shadowColor: '#000',
                    shadowOpacity: 0.15,
                    shadowRadius: 4,
                    shadowOffset: { width: 0, height: 4 },
                    elevation: 4,
                  }}
                >
                  <Icon name="arrow_downward_rounded" color={Colors.white} size={16} />
                  <View style={{ width: 6 }} />
                  <Text style={{ color: Colors.white, fontSize: 12, fontWeight: '700' }}>New Messages</Text>
                </View>
              </Pressable>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
