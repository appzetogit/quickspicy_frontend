import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useProviderRef } from '../../../../core/state/riverpod';
import { HapticService } from '../../../../core/services/haptic_service';
import { socketServiceProvider } from '../../../../core/services/socket_service';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import { AppTheme } from '../../../../core/theme/app_theme';
import { Colors } from '../../../../presentation/branding/app_colors';
import { useIsDarkMode } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { h, r, sp, sw, w } from '../../../../ui/screen_util';
import { Text, TextInput } from '../../../../ui/Text';
import { chatRepositoryProvider } from '../../data/chat_repository';
import { ChatMessage } from '../../data/models/chat_message';
import { useActiveTripNavigator } from '../../../orders/presentation/screens/active_trip_screen';

export interface ChatScreenProps {
  peerRole: string;
  peerId?: string | null;
  orderId?: string | null;
  title: string;
  subtitle?: string | null;
}

/**
 * A chat thread with the customer (`peerRole: 'USER'`) or the restaurant
 * (`peerRole: 'RESTAURANT'`) on an active order ([orderId] set), or the
 * ADMIN support desk (`peerRole: 'ADMIN'`, no order).
 */
export function ChatScreen({ peerRole, peerId = null, orderId = null, title, subtitle = null }: ChatScreenProps) {
  const tripNav = useActiveTripNavigator();
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const isDarkMode = useIsDarkMode();
  const theme = isDarkMode ? AppTheme.darkTheme : AppTheme.lightTheme;
  const palette = useAppPalette();

  const [text, setText] = useState('');
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const [messages, setMessagesState] = useState<ChatMessage[]>([]);
  const messagesRef = useRef<ChatMessage[]>([]);
  const conversationIdRef = useRef<string | null>(null);
  const [loading, setLoadingState] = useState(true);
  const loadingRef = useRef(true);
  const [sending, setSendingState] = useState(false);
  const sendingRef = useRef(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typingResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshingRef = useRef(false);
  const mountedRef = useRef(true);

  const setMessages = (next: ChatMessage[]) => {
    messagesRef.current = next;
    setMessagesState(next);
  };
  const setLoading = (v: boolean) => {
    loadingRef.current = v;
    setLoadingState(v);
  };
  const setSending = (v: boolean) => {
    sendingRef.current = v;
    setSendingState(v);
  };

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      listRef.current?.scrollToEnd({ animated: true });
    });
  }, []);

  // Latest closures for timers and listeners.
  const latest = useRef({ load: async () => {}, refresh: async () => {} });

  latest.current.load = async () => {
    const repo = ref.read(chatRepositoryProvider);
    const conversationsResult = await repo.getConversations();
    let conversationId = null as string | null;
    conversationsResult.when({
      success: (conversations) => {
        for (const c of conversations) {
          const orderMatches = orderId == null ? c.orderId == null : c.orderId === orderId;
          if (orderMatches && c.peerRole === peerRole) {
            conversationId = c.conversationId;
            break;
          }
        }
      },
      failure: () => {},
    });

    if (conversationId == null) {
      if (mountedRef.current) setLoading(false);
      return;
    }

    conversationIdRef.current = conversationId;
    const historyResult = await repo.getMessages({ conversationId });
    if (!mountedRef.current) return;
    historyResult.when({
      success: (page) => {
        setMessages([...page.messages]);
        setLoading(false);
      },
      failure: (err) => {
        setError(err.message);
        setLoading(false);
      },
    });
    scrollToBottom();
  };

  /**
   * Picks up messages the socket did not deliver. Silent: no spinner, and a
   * failure just waits for the next tick.
   */
  latest.current.refresh = async () => {
    if (!mountedRef.current || refreshingRef.current || loadingRef.current) return;
    const conversationId = conversationIdRef.current;
    if (conversationId == null) {
      void latest.current.load();
      return;
    }
    refreshingRef.current = true;
    try {
      const result = await ref.read(chatRepositoryProvider).getMessages({ conversationId });
      if (!mountedRef.current) return;
      result.when({
        success: (page) => {
          const known = new Set(messagesRef.current.map((m) => m.id));
          if (page.messages.every((m) => known.has(m.id))) return;
          setMessages([...page.messages]);
          scrollToBottom();
        },
        failure: () => {},
      });
    } finally {
      refreshingRef.current = false;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    void latest.current.load();
    // The socket alone missed messages: one sent while the app was in the
    // background (Android cuts a backgrounded app's network), or after a
    // reconnect that did not rejoin the room, never appeared until the chat
    // was reopened. A light re-fetch every few seconds closes that gap.
    const poll = setInterval(() => void latest.current.refresh(), 3000);
    const socket = ref.read(socketServiceProvider);

    const messageSub = socket.onChatMessage.listen((data) => {
      const message = ChatMessage.fromJson(data);
      if (orderId != null && message.orderId !== orderId) return;
      // An order has a customer thread and a restaurant thread; before this
      // one's conversation id is known, the roles are what tell them apart.
      if (message.senderRole !== peerRole && message.recipientRole !== peerRole) return;
      if (conversationIdRef.current != null && message.conversationId !== conversationIdRef.current) return;
      if (messagesRef.current.some((m) => m.id === message.id)) return;
      conversationIdRef.current ??= message.conversationId;
      setMessages([...messagesRef.current, message]);
      scrollToBottom();
    });

    const typingSub = socket.onChatTyping.listen((data) => {
      if (conversationIdRef.current == null || data['conversationId'] !== conversationIdRef.current) return;
      if (data['fromRole'] !== peerRole) return;
      setPeerTyping(typeof data['typing'] === 'boolean' ? data['typing'] : false);
    });

    // Back from the background, e.g. after tapping the message's notification:
    // the network returns a moment after the app does, so try now and twice more.
    const resumeTimers: Array<ReturnType<typeof setTimeout>> = [];
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      for (const ms of [0, 1200, 3000]) {
        resumeTimers.push(setTimeout(() => void latest.current.refresh(), ms));
      }
    });

    return () => {
      mountedRef.current = false;
      appStateSub.remove();
      resumeTimers.forEach(clearTimeout);
      clearInterval(poll);
      messageSub.cancel();
      typingSub.cancel();
      if (typingResetTimer.current) clearTimeout(typingResetTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emitTyping = (typing: boolean) => {
    if (peerRole !== 'ADMIN' && peerId == null) return;
    ref.read(socketServiceProvider).sendChatTyping({
      toRole: peerRole,
      toId: peerId,
      conversationId: conversationIdRef.current ?? '',
      typing,
    });
  };

  const onTextChanged = (value: string) => {
    setText(value);
    if (typingResetTimer.current) clearTimeout(typingResetTimer.current);
    emitTyping(value.length > 0);
    if (value.length > 0) {
      typingResetTimer.current = setTimeout(() => emitTyping(false), 2000);
    }
  };

  const send = async () => {
    const trimmed = text.trim();
    if (trimmed.length === 0 || sendingRef.current) return;
    setSending(true);
    setError(null);
    setText('');
    if (typingResetTimer.current) clearTimeout(typingResetTimer.current);
    emitTyping(false);

    const result = await ref.read(chatRepositoryProvider).sendMessage({
      peerRole,
      peerId,
      orderId,
      text: trimmed,
    });
    if (!mountedRef.current) return;
    result.when({
      success: (message) => {
        conversationIdRef.current ??= message.conversationId;
        if (!messagesRef.current.some((m) => m.id === message.id)) {
          setMessages([...messagesRef.current, message]);
        }
        setSending(false);
        scrollToBottom();
      },
      failure: (err) => {
        setError(err.message);
        setSending(false);
      },
    });
  };

  const bgColor = isDarkMode ? AppColors.darkBackground : AppColors.lightSurfaceVariant;
  const textColor = palette.textPrimary;
  const primary = theme.primaryColor;

  return (
    <View style={{ flex: 1, backgroundColor: bgColor }}>
      {/* AppBar */}
      <View
        style={{
          paddingTop: insets.top,
          backgroundColor: theme.scaffoldBackgroundColor,
          shadowColor: '#000',
          shadowOpacity: 0.2,
          shadowRadius: 0.5,
          shadowOffset: { width: 0, height: 0.5 },
          elevation: 0.5,
          zIndex: 1,
        }}
      >
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={() => {
              HapticService.light();
              // Inside the trip overlay the page sits on its own stack.
              if (tripNav) tripNav.pop();
              else router.pop();
            }}
            hitSlop={4}
            style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back_rounded" size={24} color={textColor} />
          </Pressable>
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Text style={{ fontWeight: '800', fontSize: sp(15), color: textColor }} numberOfLines={1}>
              {title}
            </Text>
            {peerTyping ? (
              <Text style={{ fontSize: sp(11), color: primary }}>typing…</Text>
            ) : subtitle != null ? (
              <Text style={{ fontSize: sp(11), color: Colors.grey500 }}>{subtitle}</Text>
            ) : null}
          </View>
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1 }}>
          {loading ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator color={primary} />
            </View>
          ) : messages.length === 0 ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: Colors.grey500, fontSize: sp(13) }}>No messages yet. Say hello!</Text>
            </View>
          ) : (
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(m, i) => m.id || String(i)}
              contentContainerStyle={{ paddingHorizontal: w(12), paddingVertical: h(12) }}
              renderItem={({ item }) => <Bubble message={item} isDarkMode={isDarkMode} primary={primary} />}
            />
          )}
        </View>
        {error != null && (
          <View style={{ paddingHorizontal: w(12), paddingVertical: h(4) }}>
            <Text style={{ color: AppColors.error, fontSize: 12 }}>{error}</Text>
          </View>
        )}
        <View style={{ paddingBottom: insets.bottom }}>
          <View
            style={{
              paddingLeft: w(12),
              paddingTop: h(8),
              paddingRight: w(12),
              paddingBottom: h(8),
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <View style={{ flex: 1 }}>
              <TextInput
                value={text}
                onChangeText={onTextChanged}
                multiline
                numberOfLines={1}
                maxLength={2000}
                placeholder="Type a message…"
                placeholderTextColor={isDarkMode ? Colors.white54 : Colors.black54}
                style={{
                  backgroundColor: isDarkMode ? Colors.white10 : Colors.white,
                  paddingHorizontal: w(16),
                  paddingVertical: h(12),
                  borderRadius: r(24),
                  fontSize: 16,
                  // minLines 1 / maxLines 4
                  maxHeight: h(12) * 2 + 16 * 1.5 * 4,
                  textAlignVertical: 'center',
                  color: textColor,
                }}
              />
            </View>
            <View style={{ width: w(8) }} />
            <Pressable onPress={() => void send()}>
              <View
                style={{
                  width: r(44),
                  height: r(44),
                  borderRadius: r(22),
                  backgroundColor: primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {sending ? (
                  <View style={{ padding: r(12) }}>
                    <ActivityIndicator size="small" color={AppColors.onPrimary} />
                  </View>
                ) : (
                  <Icon name="send_rounded" size={24} color={AppColors.onPrimary} />
                )}
              </View>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function Bubble({ message, isDarkMode, primary }: { message: ChatMessage; isDarkMode: boolean; primary: string }) {
  const isMine = message.isFromDeliveryPartner;
  const bubbleColor = isMine ? primary : isDarkMode ? Colors.white10 : Colors.white;
  const textColor = isMine ? AppColors.onPrimary : isDarkMode ? Colors.white : AppColors.lightTextPrimary;

  return (
    <View style={{ alignItems: isMine ? 'flex-end' : 'flex-start' }}>
      <View
        style={{
          marginBottom: h(8),
          paddingHorizontal: w(14),
          paddingVertical: h(10),
          maxWidth: sw(0.75),
          backgroundColor: bubbleColor,
          borderTopLeftRadius: r(16),
          borderTopRightRadius: r(16),
          borderBottomLeftRadius: isMine ? r(16) : r(4),
          borderBottomRightRadius: isMine ? r(4) : r(16),
          shadowColor: '#000',
          shadowOpacity: 0.06,
          shadowRadius: 3,
          shadowOffset: { width: 0, height: 2 },
          elevation: 3,
        }}
      >
        <Text style={{ color: textColor, fontSize: sp(14) }}>{message.text}</Text>
      </View>
    </View>
  );
}
