import { io, type Socket } from 'socket.io-client';
import { ApiConfig } from '../../core/config/api_config';
import { StreamController, type Stream } from '../../core/state/riverpod';

/**
 * Events the user app cares about. `new_order`, `order_claimed` and friends
 * are restaurant/rider/admin events and are deliberately ignored.
 */
export enum OrderSocketEvent {
  statusUpdate = 'statusUpdate',
  orderReady = 'orderReady',
  riderMoved = 'riderMoved',
  dropOtp = 'dropOtp',
}

export class OrderSocketMessage {
  constructor(
    readonly event: OrderSocketEvent,
    readonly data: Record<string, any>,
  ) {}

  private static _num(v: unknown): number | null {
    if (typeof v === 'number') return v;
    if (typeof v === 'string') {
      const t = v.trim();
      if (t.length === 0) return null;
      const n = Number(t);
      return Number.isNaN(n) ? null : n;
    }
    return null;
  }

  // The location-update payload sends numbers (int or double), plus legacy
  // `boy_lat`/`boy_lng` aliases — parse all of them robustly.
  get lat(): number | null {
    return OrderSocketMessage._num(this.data['lat'] ?? this.data['latitude'] ?? this.data['boy_lat']);
  }
  get lng(): number | null {
    return OrderSocketMessage._num(this.data['lng'] ?? this.data['longitude'] ?? this.data['boy_lng']);
  }
  get heading(): number {
    return OrderSocketMessage._num(this.data['heading']) ?? 0.0;
  }
  get otp(): string | null {
    const v = this.data['otp'];
    return v == null ? null : `${v}`;
  }
  get orderId(): string | null {
    const v = this.data['orderId'] ?? this.data['orderMongoId'];
    return v == null ? null : `${v}`;
  }

  get orderStatus(): string | null {
    const v = this.data['orderStatus'];
    return v == null ? null : `${v}`;
  }

  /**
   * True when the order was called off — by the customer, the restaurant or
   * support. The backend's statuses are all `cancelled_by_*`.
   */
  get isCancelled(): boolean {
    return this.orderStatus?.includes('cancel') ?? false;
  }

  /** The server's own wording for the change, shown to the customer verbatim. */
  get message(): string | null {
    const v = this.data['message'] ?? this.data['title'];
    return v == null ? null : `${v}`;
  }
}

/** One `chat:message` or `chat:typing` payload. */
export class ChatSocketMessage {
  constructor(readonly data: Record<string, any>) {}
}

function asMap(payload: unknown): Record<string, any> {
  return payload != null && typeof payload === 'object' && !Array.isArray(payload)
    ? (payload as Record<string, any>)
    : {};
}

/**
 * The app's single Socket.IO connection — shared by order tracking and chat.
 *
 * Sockets are an optimisation, not the contract — both tracking and chat
 * must still work by polling. This class never throws upward: if the socket
 * can't connect, callers simply keep polling/pulling.
 *
 * One connection is opened for the app's lifetime (see
 * `di/socket_providers.ts`); `joinTracking`/`leaveTracking` layer per-order
 * rooms on top without opening a second connection.
 */
export class SocketService {
  /**
   * The latest stored access token. Read on every handshake, so a token the
   * HTTP layer renewed in the meantime is what a reconnect presents.
   */
  private readonly _readAccessToken: (() => Promise<string | null>) | null;

  /**
   * Renews the access token through the HTTP layer's own refresh. True when
   * a fresh token is now stored.
   */
  private readonly _refreshAccessToken: (() => Promise<boolean>) | null;

  constructor({
    readAccessToken,
    refreshAccessToken,
  }: {
    readAccessToken?: (() => Promise<string | null>) | null;
    refreshAccessToken?: (() => Promise<boolean>) | null;
  } = {}) {
    this._readAccessToken = readAccessToken ?? null;
    this._refreshAccessToken = refreshAccessToken ?? null;
  }

  private _socket: Socket | null = null;

  /** The token [connect] was given — used only if storage has none. */
  private _fallbackToken: string | null = null;

  /** Single-flight: one refused handshake renews the token once. */
  private _authRecovery: Promise<void> | null = null;

  /**
   * Refusals in a row despite a fresh token. Reset on every connect, so a
   * server that keeps refusing a valid token can't spin us in a loop.
   */
  private _authRecoveries = 0;
  private static readonly _maxAuthRecoveries = 3;

  private _authRetryTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly _orderController = new StreamController<OrderSocketMessage>();
  private readonly _chatMessageController = new StreamController<ChatSocketMessage>();
  private readonly _chatTypingController = new StreamController<ChatSocketMessage>();
  private readonly _trackedOrderIds = new Set<string>();

  get orderEvents(): Stream<OrderSocketMessage> {
    return this._orderController.stream;
  }
  get chatMessages(): Stream<ChatSocketMessage> {
    return this._chatMessageController.stream;
  }
  get chatTyping(): Stream<ChatSocketMessage> {
    return this._chatTypingController.stream;
  }
  get isConnected(): boolean {
    return this._socket?.connected ?? false;
  }

  /** Connects (or reconnects, if the token changed) once for the app. */
  connect(accessToken: string) {
    this._fallbackToken = accessToken;
    const existing = this._socket;
    if (existing != null) {
      // A socket the server refused (expired token) is destroyed and never
      // retries on its own. Re-open the same socket — its listeners survive —
      // and the handshake picks up the latest stored token.
      if (!existing.connected && !existing.active) existing.connect();
      return;
    }

    try {
      const socket = io(ApiConfig.host, {
        // Keep 'polling' first — some networks block the initial
        // websocket upgrade handshake.
        transports: ['polling', 'websocket'],
        // Token as a callback: Socket.IO calls it on every handshake, including
        // each automatic reconnect, so the access token is never a stale copy
        // captured when the app first connected.
        auth: (cb) => this._sendAuth(cb),
        autoConnect: false,
        reconnection: true,
        reconnectionAttempts: 1 << 30,
        reconnectionDelay: 2000,
        reconnectionDelayMax: 10000,
      });

      // Re-joins every tracked room on every (re)connect, so a dropped socket
      // resumes tracking automatically without any caller doing anything.
      socket.on('connect', () => {
        this._log('connected');
        this._authRecoveries = 0;
        for (const id of this._trackedOrderIds) {
          socket.emit('join-tracking', id);
        }
      });
      socket.io.on('reconnect', () => {
        this._log('reconnected');
        for (const id of this._trackedOrderIds) {
          socket.emit('join-tracking', id);
        }
      });

      socket.on('order_status_update', (d: unknown) => this._emitOrder(OrderSocketEvent.statusUpdate, d));
      socket.on('order_ready', (d: unknown) => this._emitOrder(OrderSocketEvent.orderReady, d));
      socket.on('location-update', (d: unknown) => this._emitOrder(OrderSocketEvent.riderMoved, d));
      socket.on('delivery_drop_otp', (d: unknown) => this._emitOrder(OrderSocketEvent.dropOtp, d));
      socket.on('chat:message', (d: unknown) => this._emitChat(this._chatMessageController, d));
      socket.on('chat:typing', (d: unknown) => this._emitChat(this._chatTypingController, d));

      socket.on('connect_error', (e: Error & { data?: unknown }) => {
        this._log(`connect error: ${e?.message ?? e}${e?.data != null ? ` ${JSON.stringify(e.data)}` : ''}`);
        // The server refuses an expired token and Socket.IO never retries a
        // refusal — renew the token and reconnect, or live updates die.
        if (this._isAuthError(e)) this._recoverAuth(socket);
      });
      socket.io.on('error', (e: Error) => this._log(`error: ${e}`));

      socket.connect();
      this._socket = socket;
    } catch (e) {
      // Polling covers us; never surface a socket failure to the UI.
      this._log(`socket unavailable: ${e}`);
    }
  }

  /**
   * Joins `tracking:<orderId>` — the server verifies the order actually
   * belongs to this user and silently refuses otherwise.
   */
  joinTracking(orderId: string) {
    this._trackedOrderIds.add(orderId);
    this._socket?.emit('join-tracking', orderId);
  }

  leaveTracking(orderId: string) {
    this._trackedOrderIds.delete(orderId);
    this._socket?.emit('leave-tracking', orderId);
  }

  emitChatTyping({
    toRole,
    toId,
    conversationId,
    typing,
  }: {
    toRole: string;
    toId?: string | null;
    conversationId: string;
    typing: boolean;
  }) {
    const payload: Record<string, any> = { toRole };
    if (toId != null) payload['toId'] = toId;
    payload['conversationId'] = conversationId;
    payload['typing'] = typing;
    this._socket?.emit('chat:typing', payload);
  }

  private _emitOrder(event: OrderSocketEvent, payload: unknown) {
    if (this._orderController.isClosed) return;
    this._orderController.add(new OrderSocketMessage(event, asMap(payload)));
  }

  private _emitChat(controller: StreamController<ChatSocketMessage>, payload: unknown) {
    if (controller.isClosed) return;
    controller.add(new ChatSocketMessage(asMap(payload)));
  }

  // ---------------------------------------------------------- token expiry

  /** Socket.IO's `auth` callback: hands over the latest stored token. */
  private _sendAuth(send: (data: object) => void) {
    void (async () => {
      let token: string | null = null;
      try {
        token = (await this._readAccessToken?.()) ?? null;
      } catch (_) {
        // Storage hiccup — fall back to the token we were given.
      }
      if (token == null || token.length === 0) token = this._fallbackToken;
      send({ token });
    })();
  }

  /** The backend refuses with `AUTH_MISSING` / `AUTH_INVALID`. */
  private _isAuthError(error: unknown): boolean {
    const e = error as { message?: unknown; data?: unknown } | null;
    const text = `${e?.message ?? error} ${e?.data != null ? JSON.stringify(e.data) : ''}`.toUpperCase();
    return text.includes('AUTH_INVALID') || text.includes('AUTH_MISSING') || text.includes('UNAUTHORIZED');
  }

  private _recoverAuth(socket: Socket) {
    if (this._authRecovery != null) return;
    this._authRecovery = this._doRecoverAuth(socket).finally(() => {
      this._authRecovery = null;
    });
  }

  private async _doRecoverAuth(socket: Socket): Promise<void> {
    const refresh = this._refreshAccessToken;
    if (refresh == null) return;
    if (this._authRecoveries >= SocketService._maxAuthRecoveries) {
      this._log('auth refused again after refresh — giving up until next connect');
      return;
    }
    this._authRecoveries++;

    let renewed = false;
    try {
      renewed = await refresh();
    } catch (_) {
      renewed = false;
    }
    // Logged out (or replaced) while the refresh was in flight.
    if (this._socket !== socket) return;

    if (renewed) {
      this._log('token renewed — reconnecting');
      if (!socket.connected) socket.connect();
      return;
    }

    // A refused refresh token clears storage: the session is over, stay
    // down quietly. Still holding a token means the refresh just couldn't
    // reach the server — try again shortly.
    let token: string | null = null;
    try {
      token = (await this._readAccessToken?.()) ?? null;
    } catch (_) {
      // Unreadable storage — treat as signed out.
    }
    if (token == null || token.length === 0) {
      this._log('session ended — socket stays down');
      return;
    }
    this._authRecoveries--;
    if (this._authRetryTimer != null) clearTimeout(this._authRetryTimer);
    this._authRetryTimer = setTimeout(() => {
      if (this._socket === socket && !socket.connected) socket.connect();
    }, 15000);
  }

  /** Disconnects entirely — called on logout. A fresh [connect] re-opens. */
  disconnect() {
    const socket = this._socket;
    this._socket = null;
    if (this._authRetryTimer != null) clearTimeout(this._authRetryTimer);
    this._authRetryTimer = null;
    this._authRecoveries = 0;
    this._trackedOrderIds.clear();
    if (socket == null) return;
    try {
      socket.removeAllListeners();
      socket.io.removeAllListeners();
      socket.disconnect();
    } catch (_) {
      // Already gone.
    }
  }

  dispose() {
    this.disconnect();
    this._orderController.close();
    this._chatMessageController.close();
    this._chatTypingController.close();
  }

  private _log(msg: string) {
    if (__DEV__) console.log(`[Socket] ${msg}`);
  }
}
