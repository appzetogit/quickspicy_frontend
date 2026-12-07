import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { socketServiceProvider } from '../../../../core/services/socket_service';
import { useProviderRef } from '../../../../core/state/riverpod';
import { Colors } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { Text, TextInput } from '../../../../ui/Text';
import { router } from '../../../../ui/router';
import { chatRepositoryProvider } from '../../data/chat_repository';
import { ChatMessage } from '../../data/models/chat_message';

export interface ChatScreenProps {
  peerRole: string;
  peerId?: string | null;
  orderId?: string | null;
  title: string;
  subtitle?: string | null;
}

function asMap(data: any): Record<string, any> {
  if (data != null && typeof data === 'object' && !Array.isArray(data)) return data;
  return {};
}

/**
 * A chat thread with either a counterpart on an active order or the ADMIN
 * support desk (`peerRole: 'ADMIN'`, no order).
 */
export function ChatScreen(props: ChatScreenProps) {
  const { peerRole, title, subtitle } = props;
  const peerId = props.peerId ?? null;
  const orderId = props.orderId ?? null;
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();

  const [text, setText] = useState('');
  const [messages, setMessagesState] = useState<ChatMessage[]>([]);
  const [loading, setLoadingState] = useState(true);
  const [sending, setSendingState] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mirrors of the State fields, read synchronously by socket handlers / timers.
  const messagesRef = useRef<ChatMessage[]>([]);
  const conversationIdRef = useRef<string | null>(null);
  const loadingRef = useRef(true);
  const sendingRef = useRef(false);
  const refreshingRef = useRef(false);
  const mountedRef = useRef(true);
  const typingResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const setMessages = (list: ChatMessage[]) => {
    messagesRef.current = list;
    setMessagesState(list);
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
      if (!mountedRef.current) return;
      listRef.current?.scrollToEnd({ animated: true }); // 250ms easeOut in Flutter
    });
  }, []);

  // Latest closures for timers / listeners registered once.
  const loadRef = useRef<() => Promise<void>>(async () => {});
  const refreshRef = useRef<() => Promise<void>>(async () => {});

  loadRef.current = async () => {
    try {
      const repo = ref.read(chatRepositoryProvider);
      const conversations = await repo.getConversations({ orderId });
      let conversationId: string | null = null;
      for (const c of conversations) {
        const orderMatches = orderId == null ? c.orderId == null : c.orderId === orderId;
        if (orderMatches && c.peerRole === peerRole) {
          conversationId = c.conversationId;
          break;
        }
      }

      if (conversationId == null) {
        if (mountedRef.current) setLoading(false);
        return;
      }

      conversationIdRef.current = conversationId;
      const history = await repo.getMessages({ conversationId });
      if (!mountedRef.current) return;
      setMessages([...history.messages]);
      setLoading(false);
      scrollToBottom();
    } catch (e) {
      if (!mountedRef.current) return;
      setError(e instanceof ApiException ? e.message : 'Could not load messages.');
      setLoading(false);
    }
  };

  /** Silent re-fetch for messages the socket did not deliver. */
  refreshRef.current = async () => {
    if (!mountedRef.current || refreshingRef.current || loadingRef.current) return;
    const conversationId = conversationIdRef.current;
    if (conversationId == null) {
      void loadRef.current();
      return;
    }
    refreshingRef.current = true;
    try {
      const history = await ref.read(chatRepositoryProvider).getMessages({ conversationId });
      if (!mountedRef.current) return;
      const known = new Set(messagesRef.current.map((m) => m.id));
      if (history.messages.every((m) => known.has(m.id))) return;
      setMessages([...history.messages]);
      scrollToBottom();
    } catch {
      // Next tick tries again.
    } finally {
      refreshingRef.current = false;
    }
  };

  const onSocketMessage = useRef((raw: any) => {
    const data = asMap(raw);
    const message = ChatMessage.fromJson(data);
    if (orderId != null && message.orderId !== orderId) return;
    if (conversationIdRef.current != null && message.conversationId !== conversationIdRef.current) return;
    // Before the thread exists, every chat:message reaching this restaurant
    // arrives here -- a rider writing about some order must not land in the
    // support thread. Only messages to or from this thread's peer count.
    if (message.senderRole !== peerRole && message.recipientRole !== peerRole) {
      return;
    }
    if (messagesRef.current.some((m) => m.id === message.id)) return;
    if (!mountedRef.current) return;
    conversationIdRef.current ??= message.conversationId;
    setMessages([...messagesRef.current, message]);
    scrollToBottom();
  }).current;

  const onSocketTyping = useRef((raw: any) => {
    const data = asMap(raw);
    if (conversationIdRef.current == null || data['conversationId'] !== conversationIdRef.current) return;
    if (data['fromRole'] !== peerRole) return;
    if (!mountedRef.current) return;
    setPeerTyping(typeof data['typing'] === 'boolean' ? data['typing'] : false);
  }).current;

  useEffect(() => {
    mountedRef.current = true;
    void loadRef.current();
    // The socket alone missed messages sent while the app was in the
    // background or between reconnects; they showed only on reopening.
    const poll = setInterval(() => void refreshRef.current(), 3000);
    const socket = ref.read(socketServiceProvider);
    void socket.connect();
    socket.on('chat:message', onSocketMessage);
    socket.on('chat:typing', onSocketTyping);

    // Back from the background: the network returns a moment after the app.
    const resumeTimers: ReturnType<typeof setTimeout>[] = [];
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      for (const ms of [0, 1200, 3000]) {
        resumeTimers.push(setTimeout(() => void refreshRef.current(), ms));
      }
    });

    return () => {
      mountedRef.current = false;
      appStateSub.remove();
      resumeTimers.forEach(clearTimeout);
      clearInterval(poll);
      socket.off('chat:message', onSocketMessage);
      socket.off('chat:typing', onSocketTyping);
      if (typingResetTimer.current) clearTimeout(typingResetTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emitTyping = (typing: boolean) => {
    if (peerRole !== 'ADMIN' && peerId == null) return;
    ref.read(socketServiceProvider).emit('chat:typing', {
      toRole: peerRole,
      ...(peerId != null ? { toId: peerId } : {}),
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

    try {
      const message = await ref.read(chatRepositoryProvider).sendMessage({
        peerRole,
        peerId,
        orderId,
        text: trimmed,
      });
      if (!mountedRef.current) return;
      conversationIdRef.current ??= message.conversationId;
      if (!messagesRef.current.some((m) => m.id === message.id)) {
        setMessages([...messagesRef.current, message]);
      }
      setSending(false);
      scrollToBottom();
    } catch (e) {
      if (!mountedRef.current) return;
      setError(e instanceof ApiException ? e.message : 'Could not send. Try again.');
      setSending(false);
    }
  };

  const isDark = theme.isDark;
  const bg = isDark ? AppColors.backgroundDark : AppColors.backgroundLight;
  const textColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const secondary = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  const buildBubble = (message: ChatMessage) => {
    const mine = message.isFromRestaurant;
    return (
      <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
        <View
          style={{
            marginBottom: 10,
            paddingHorizontal: 14,
            paddingVertical: 10,
            maxWidth: screenWidth * 0.72,
            backgroundColor: mine ? AppColors.primary : isDark ? AppColors.surfaceDark : Colors.white,
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            borderBottomLeftRadius: mine ? 16 : 4,
            borderBottomRightRadius: mine ? 4 : 16,
          }}
        >
          <Text style={{ color: mine ? Colors.white : textColor, fontSize: 14 }}>{message.text}</Text>
        </View>
      </View>
    );
  };

  const buildBody = () => {
    if (loading) {
      return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={AppColors.primary} />
        </View>
      );
    }
    if (error != null && messages.length === 0) {
      return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: secondary, textAlign: 'center' }}>{error}</Text>
        </View>
      );
    }
    if (messages.length === 0) {
      return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: secondary, fontSize: 14 }}>Say hello 👋</Text>
        </View>
      );
    }
    return (
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m, i) => (m.id ? m.id : `i${i}`)}
        contentContainerStyle={{ padding: 16 }}
        renderItem={({ item }) => buildBubble(item)}
      />
    );
  };

  const buildComposer = () => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 10,
        backgroundColor: isDark ? AppColors.surfaceDark : Colors.white,
        borderTopWidth: 1,
        borderTopColor: isDark ? Colors.white12 : '#E2E8F0',
      }}
    >
      <TextInput
        value={text}
        onChangeText={onTextChanged}
        onSubmitEditing={() => void send()}
        placeholder="Message..."
        placeholderTextColor={theme.hintColor}
        returnKeyType="send"
        style={{
          flex: 1,
          color: textColor,
          backgroundColor: isDark ? Colors.white10 : AppColors.primarySurfaceSoft,
          paddingHorizontal: 16,
          paddingVertical: 10,
          borderRadius: 24,
        }}
      />
      <View style={{ width: 8 }} />
      <Pressable
        onPress={sending ? undefined : () => void send()}
        disabled={sending}
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          backgroundColor: AppColors.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {sending ? (
          <ActivityIndicator size="small" color={Colors.white} />
        ) : (
          <Icon name="send_rounded" color={Colors.white} size={20} />
        )}
      </Pressable>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      {/* AppBar */}
      <View
        style={{
          paddingTop: insets.top,
          backgroundColor: isDark ? AppColors.surfaceDark : Colors.white,
        }}
      >
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={() => {
              if (router.canPop()) router.pop();
            }}
            hitSlop={8}
            style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back_rounded" color={textColor} />
          </Pressable>
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Text numberOfLines={1} style={{ color: textColor, fontWeight: '800', fontSize: 15 }}>
              {title}
            </Text>
            {peerTyping ? (
              <Text style={{ color: AppColors.primary, fontSize: 11.5, fontWeight: '600' }}>typing…</Text>
            ) : subtitle != null ? (
              <Text numberOfLines={1} style={{ color: secondary, fontSize: 11.5 }}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
      </View>
      <KeyboardAvoidingView
        style={{ flex: 1, paddingBottom: insets.bottom }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={{ flex: 1 }}>{buildBody()}</View>
        {error != null && messages.length > 0 ? (
          <View style={{ paddingHorizontal: 12, paddingVertical: 4 }}>
            <Text style={{ color: AppColors.error, fontSize: 12 }}>{error}</Text>
          </View>
        ) : null}
        {buildComposer()}
      </KeyboardAvoidingView>
    </View>
  );
}
