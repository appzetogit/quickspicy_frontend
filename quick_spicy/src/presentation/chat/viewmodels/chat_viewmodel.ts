import { Notifier, NotifierProvider, Provider, type StreamSubscription } from '../../../core/state/riverpod';
import { ChatMessage } from '../../../data/models/chat_model';
import { chatRemoteDataSourceProvider } from '../../../di/chat_providers';
import { tokenStorageProvider } from '../../../di/network_providers';
import { pushServiceProvider } from '../../../di/push_providers';
import { socketServiceProvider } from '../../../di/socket_providers';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';

/**
 * Identifies one chat thread. For the delivery-partner chat, [orderId]
 * uniquely pins the conversation; support chat (`peerRole: ADMIN`) needs
 * neither [peerId] nor [orderId].
 */
export type ChatTarget = { peerRole: string; peerId: string | null; orderId: string | null };

export class ChatState {
  readonly messages: ChatMessage[];
  readonly conversationId: string | null;
  readonly isLoading: boolean;
  readonly isSending: boolean;
  readonly error: string | null;
  readonly peerTyping: boolean;

  constructor(
    p: {
      messages?: ChatMessage[];
      conversationId?: string | null;
      isLoading?: boolean;
      isSending?: boolean;
      error?: string | null;
      peerTyping?: boolean;
    } = {},
  ) {
    this.messages = p.messages ?? [];
    this.conversationId = p.conversationId ?? null;
    this.isLoading = p.isLoading ?? true;
    this.isSending = p.isSending ?? false;
    this.error = p.error ?? null;
    this.peerTyping = p.peerTyping ?? false;
  }

  copyWith(p: {
    messages?: ChatMessage[];
    conversationId?: string | null;
    isLoading?: boolean;
    isSending?: boolean;
    error?: string | null;
    peerTyping?: boolean;
    clearError?: boolean;
  }): ChatState {
    return new ChatState({
      messages: p.messages ?? this.messages,
      conversationId: p.conversationId ?? this.conversationId,
      isLoading: p.isLoading ?? this.isLoading,
      isSending: p.isSending ?? this.isSending,
      error: p.clearError ? null : (p.error ?? this.error),
      peerTyping: p.peerTyping ?? this.peerTyping,
    });
  }
}

export class ChatViewModel extends Notifier<ChatState> {
  private messageSub: StreamSubscription | null = null;
  private pushSub: StreamSubscription | null = null;
  private typingSub: StreamSubscription | null = null;
  private typingResetTimer: ReturnType<typeof setTimeout> | null = null;
  private poll: ReturnType<typeof setInterval> | null = null;

  constructor(readonly arg: ChatTarget) {
    super();
  }

  /**
   * While the chat screen is open: re-reads the thread every few seconds, so
   * the other side's messages appear even when the live socket is down.
   */
  startPolling() {
    if (this.poll) clearInterval(this.poll);
    // Whether or not the socket says it is connected: it can be connected and
    // still not deliver this thread's messages (a missed room join after a
    // reconnect), and the chat then never updated.
    this.poll = setInterval(() => void this.pollOnce(), 3000);
  }

  stopPolling() {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
  }

  private async pollOnce(): Promise<void> {
    if (!this.ref.mounted) return;
    try {
      const remote = this.ref.read(chatRemoteDataSourceProvider);
      let convId = this.state.conversationId;
      if (convId == null || convId.length === 0) {
        const conversations = await remote.getConversations();
        const match = conversations.filter((c) => this.isThisConversation(c));
        if (match.length === 0) return;
        convId = match[0].conversationId;
      }
      const result = await remote.getMessages({ conversationId: convId });
      if (!this.ref.mounted) return;
      const known = new Set(this.state.messages.map((m) => m.id));
      const fresh = result.messages.filter((m) => m.id.length === 0 || !known.has(m.id));
      if (fresh.length === 0 && this.state.conversationId === convId) return;
      this.state = this.state.copyWith({ messages: result.messages, conversationId: convId });
      void remote.markRead(convId).catch(() => {});
    } catch {
      // Next tick tries again.
    }
  }

  build(): ChatState {
    this.ref.onDispose(() => {
      this.messageSub?.cancel();
      this.pushSub?.cancel();
      this.typingSub?.cancel();
      if (this.typingResetTimer) clearTimeout(this.typingResetTimer);
      if (this.poll) clearInterval(this.poll);
    });
    this.listenSocket();
    this.listenPush();
    void Promise.resolve().then(() => this.init());
    return new ChatState();
  }

  private listenPush() {
    const pushService = this.ref.read(pushServiceProvider);
    this.pushSub = pushService.onForeground.listen((msg: any) => {
      const data: Record<string, any> = msg.data ?? {};
      if (!this.isForThisThread(data)) return;

      const map: Record<string, any> = { ...data };
      if (map['text'] == null || String(map['text']).length === 0) {
        map['text'] = msg.notification?.body ?? '';
      }
      if (map['createdAt'] == null) {
        map['createdAt'] = new Date().toISOString();
      }

      const message = ChatMessage.fromApi(map);
      // Avoid duplicate messages
      if (this.state.messages.some((m) => m.id === message.id && m.id.length > 0)) return;

      this.state = this.state.copyWith({
        messages: [...this.state.messages, message],
        conversationId: this.state.conversationId ?? message.conversationId,
      });

      const convId = this.state.conversationId;
      if (convId != null && convId.length > 0) {
        void this.ref.read(chatRemoteDataSourceProvider).markRead(convId).catch(() => {});
      }
    });
  }

  private listenSocket() {
    const service = this.ref.read(socketServiceProvider);
    this.messageSub = service.chatMessages.listen((msg: any) => {
      const data: Record<string, any> = msg.data;
      if (!this.isForThisThread(data)) return;
      const message = ChatMessage.fromApi(data);
      // Avoid duplicating a message we just sent and already appended
      // optimistically (same id arriving back over the socket).
      if (this.state.messages.some((m) => m.id === message.id && m.id.length > 0)) return;
      this.state = this.state.copyWith({
        messages: withMessage(this.state.messages, message),
        conversationId: this.state.conversationId ?? message.conversationId,
      });
      const convId = this.state.conversationId;
      if (convId != null && convId.length > 0) {
        void this.ref.read(chatRemoteDataSourceProvider).markRead(convId).catch(() => {});
      }
    });
    this.typingSub = service.chatTyping.listen((msg: any) => {
      if (!this.isForThisThread(msg.data)) return;
      const typing = typeof msg.data['typing'] === 'boolean' ? (msg.data['typing'] as boolean) : false;
      this.state = this.state.copyWith({ peerTyping: typing });
    });
  }

  /**
   * An order has one thread per counterpart (support and the rider are
   * separate conversations on the server), so both the order and the peer's
   * role must match. Matching on the order alone opened the support thread
   * from "Chat with rider" and vice versa.
   */
  private isThisConversation(c: { orderId: string | null; peerRole: string }): boolean {
    if (c.peerRole.toUpperCase() !== this.arg.peerRole.toUpperCase()) return false;
    return this.arg.orderId == null || c.orderId === this.arg.orderId;
  }

  private isForThisThread(data: Record<string, any>): boolean {
    const convId = this.state.conversationId;
    if (convId != null && data['conversationId'] === convId) return true;
    if (this.arg.orderId != null && data['orderId'] === this.arg.orderId) {
      // Same order, but only this counterpart's thread: one side of the
      // message is the peer this chat is with.
      const role = this.arg.peerRole.toUpperCase();
      return String(data['senderRole'] ?? '').toUpperCase() === role || String(data['recipientRole'] ?? '').toUpperCase() === role;
    }
    return false;
  }

  private async init(): Promise<void> {
    this.state = this.state.copyWith({ isLoading: true, clearError: true });
    try {
      const conversations = await this.ref.read(chatRemoteDataSourceProvider).getConversations();
      const existing = conversations.filter((c) => this.isThisConversation(c));

      if (existing.length === 0) {
        // No messages exchanged yet — start with an empty thread; the first
        // send establishes the conversation.
        this.state = this.state.copyWith({ isLoading: false, messages: [] });
        return;
      }

      const conversationId = existing[0].conversationId;
      const result = await this.ref.read(chatRemoteDataSourceProvider).getMessages({ conversationId });
      this.state = this.state.copyWith({ isLoading: false, messages: result.messages, conversationId });
      void this.ref.read(chatRemoteDataSourceProvider).markRead(conversationId).catch(() => {});
    } catch {
      this.state = this.state.copyWith({ isLoading: false, error: 'Could not load messages. Pull down to retry.' });
    }
  }

  /**
   * Back from the background: Android gives the app its network back a
   * moment after it resumes, so the first fetch often fails. Try now and
   * twice more shortly after, rather than wait for the next poll.
   */
  syncSoon() {
    for (const ms of [0, 1200, 3000]) {
      setTimeout(() => void this.pollOnce(), ms);
    }
  }

  async resumeChat(): Promise<void> {
    const convId = this.state.conversationId;
    if (convId == null || convId.length === 0) return;

    // 1. Reconnect socket if needed
    const socketService = this.ref.read(socketServiceProvider);
    if (!socketService.isConnected) {
      const token = await this.ref.read(tokenStorageProvider).accessToken;
      if (token != null && token.length > 0) {
        socketService.disconnect();
        socketService.connect(token);
      }
    }

    // 2. Fetch recent messages to sync any missed ones
    try {
      const result = await this.ref.read(chatRemoteDataSourceProvider).getMessages({
        conversationId: convId,
        page: 1,
        limit: 20,
      });

      const existingIds = new Set(this.state.messages.map((m) => m.id));
      const newMessages = result.messages.filter((m) => !existingIds.has(m.id));
      if (newMessages.length > 0) {
        // Sort by createdAt
        const now = Date.now();
        newMessages.sort((a, b) => (a.createdAt?.getTime() ?? now) - (b.createdAt?.getTime() ?? now));
        this.state = this.state.copyWith({ messages: [...this.state.messages, ...newMessages] });
      }
      void this.ref.read(chatRemoteDataSourceProvider).markRead(convId).catch(() => {});
    } catch {
      // Keep existing state if offline
    }
  }

  retry(): Promise<void> {
    return this.init();
  }

  async sendMessage(text: string): Promise<string | null> {
    const trimmed = text.trim();
    if (trimmed.length === 0) return null;
    this.state = this.state.copyWith({ isSending: true, clearError: true });
    try {
      const message = await this.ref.read(chatRemoteDataSourceProvider).sendMessage({
        peerRole: this.arg.peerRole,
        peerId: this.arg.peerId,
        orderId: this.arg.orderId,
        text: trimmed,
      });
      // The socket often delivers our own message back before this request
      // returns; appending it again showed every sent message twice.
      this.state = this.state.copyWith({
        messages: withMessage(this.state.messages, message),
        conversationId: this.state.conversationId ?? message.conversationId,
        isSending: false,
      });
      return null;
    } catch {
      this.state = this.state.copyWith({ isSending: false });
      return 'Could not send. Check your connection and try again.';
    }
  }

  /**
   * Debounced typing signal — call on every keystroke; auto-clears after 3s
   * of inactivity so a forgotten field doesn't show "typing" forever.
   */
  notifyTyping() {
    const convId = this.state.conversationId;
    if (convId == null) return;
    this.ref.read(socketServiceProvider).emitChatTyping({
      toRole: this.arg.peerRole,
      toId: this.arg.peerId,
      conversationId: convId,
      typing: true,
    });
    if (this.typingResetTimer) clearTimeout(this.typingResetTimer);
    this.typingResetTimer = setTimeout(() => {
      this.ref.read(socketServiceProvider).emitChatTyping({
        toRole: this.arg.peerRole,
        toId: this.arg.peerId,
        conversationId: convId,
        typing: false,
      });
    }, 3000);
  }
}

/**
 * autoDispose: each opening of a chat loads it afresh. Kept alive, a chat
 * reopened from a notification showed the messages from the last time it was
 * open — without the one the notification was about.
 */
export const chatViewModelProvider = NotifierProvider.autoDispose.family<ChatViewModel, ChatState, ChatTarget>(
  (arg) => new ChatViewModel(arg),
);

/** The signed-in user's id, so message bubbles can tell "mine" from "theirs". */
export const currentUserIdProvider = Provider<string | null>((ref) => {
  return ref.watch(authViewModelProvider).value?.id ?? null;
});

/** [list] with [message] added at the end, unless a message with its id is already there. */
function withMessage(list: ChatMessage[], message: ChatMessage): ChatMessage[] {
  return message.id.length > 0 && list.some((m) => m.id === message.id) ? list : [...list, message];
}
