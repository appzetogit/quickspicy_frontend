import { io, type Socket } from 'socket.io-client';
import { AppState } from 'react-native';
import { NewOrderOverlayBridge } from './new_order_overlay_bridge';

import { AppConstants } from '../constants/app_constants';
import { authInterceptorProvider } from '../network/dio_client';
import { Provider, StreamController, StreamProvider, type Stream } from '../state/riverpod';
import { tokenStorageProvider } from '../storage/token_storage';

/**
 * Wraps the Socket.IO connection to the delivery backend and exposes
 * broadcast streams for the events documented in the realtime section
 * of DELIVERY_API_SPEC.md. Polling `/orders/available` remains the
 * required fallback — this is a convenience layer on top, not a
 * replacement for it.
 *
 * One tag for the whole new-order offer path, across transports.
 *
 * An offer that never reaches the partner can die in six places — the rider is
 * filtered out by dispatch, the socket is down, the push is dropped, the
 * payload is unreadable, the controller de-dupes it, the alert is withdrawn —
 * and every one of them looks identical from the outside: no alert. Grep
 * `adb logcat | grep '\[offer\]'` and the surviving line says which.
 *
 * Debug builds only: these lines carry order ids, rider earnings and partner
 * ids, so without this guard every offer a partner ever received was readable
 * via `adb logcat` on a shipped app.
 */
export function offerLog(message: string): void {
  console.log(`[offer] ${message}`);
}

type Json = Record<string, any>;

export class SocketService {
  constructor(
    opts: {
      readAccessToken?: () => Promise<string | null | undefined>;
      refreshAccessToken?: () => Promise<boolean | null | undefined>;
    } = {},
  ) {
    this._readAccessToken = opts.readAccessToken;
    this._refreshAccessToken = opts.refreshAccessToken;
  }

  /**
   * The latest stored access token. Read on every handshake, so a token the
   * HTTP layer renewed in the meantime is what a reconnect presents.
   */
  private readonly _readAccessToken?: () => Promise<string | null | undefined>;

  /**
   * Renews the access token through the HTTP layer's own refresh. True:
   * renewed. False: the session is over. Null: server unreachable.
   */
  private readonly _refreshAccessToken?: () => Promise<boolean | null | undefined>;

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

  private readonly _newOrderController = new StreamController<Json>();
  private readonly _orderClaimedController = new StreamController<Json>();
  private readonly _orderDeassignedController = new StreamController<Json>();
  private readonly _orderReadyController = new StreamController<Json>();
  private readonly _orderStatusUpdateController = new StreamController<Json>();
  private readonly _locationUpdateController = new StreamController<Json>();
  private readonly _chatMessageController = new StreamController<Json>();
  private readonly _chatTypingController = new StreamController<Json>();
  private readonly _connectionController = new StreamController<boolean>();

  get onNewOrderAvailable(): Stream<Json> {
    return this._newOrderController.stream;
  }
  get onOrderClaimed(): Stream<Json> {
    return this._orderClaimedController.stream;
  }
  get onOrderDeassigned(): Stream<Json> {
    return this._orderDeassignedController.stream;
  }
  get onOrderReady(): Stream<Json> {
    return this._orderReadyController.stream;
  }
  get onOrderStatusUpdate(): Stream<Json> {
    return this._orderStatusUpdateController.stream;
  }
  get onLocationUpdate(): Stream<Json> {
    return this._locationUpdateController.stream;
  }
  get onChatMessage(): Stream<Json> {
    return this._chatMessageController.stream;
  }
  get onChatTyping(): Stream<Json> {
    return this._chatTypingController.stream;
  }
  get onConnectionChange(): Stream<boolean> {
    return this._connectionController.stream;
  }

  get isConnected(): boolean {
    return this._socket?.connected ?? false;
  }

  connect({ accessToken, partnerId }: { accessToken: string; partnerId: string }): void {
    this.disconnect();
    this._fallbackToken = accessToken;

    const socket = io(AppConstants.apiHost, {
      // Polling first, then upgrade. websocket-only fails silently behind a
      // proxy that won't upgrade, and a rider would simply stop receiving
      // order offers with nothing on screen to say why.
      transports: ['polling', 'websocket'],
      path: '/socket.io/',
      // Token as a callback: Socket.IO calls it on every handshake, including
      // each automatic reconnect, so a reconnect never presents the copy that
      // was captured at login and has since expired.
      auth: (send) => this._sendAuth(send),
      reconnection: true,
      autoConnect: false,
    });
    this._socket = socket;

    socket.on('connect', () => {
      offerLog(`socket connected — joining delivery room ${partnerId}`);
      this._authRecoveries = 0;
      this._connectionController.add(true);
      socket.emit('join-delivery', partnerId);
    });
    socket.on('disconnect', () => {
      offerLog('socket DISCONNECTED — realtime offers cannot arrive');
      this._connectionController.add(false);
    });
    socket.on('connect_error', (e: unknown) => {
      offerLog(`socket connect error: ${e}`);
      this._connectionController.add(false);
      // The server refuses an expired token and Socket.IO never retries a
      // refusal — renew the token and reconnect, or offers and chat stop.
      if (this._isAuthError(e)) this._recoverAuth(socket);
    });

    // The backend offers every order (dispatch rounds and manual assignment)
    // as 'new_order'. DELIVERY_API_SPEC.md documents the offer as 'new_order_available' while
    // dispatch emits 'new_order'; both are handled (the controller de-dupes).
    const onOffer = (data: unknown) => {
      offerLog(`socket new_order ${this._orderRef(data)}`);
      const map = this._asMap(data);
      // In the background the offer gets the native card, exactly as the FCM
      // push would raise it — the socket is up even when the push is late.
      if (AppState.currentState !== 'active') {
        const fields: Record<string, string> = { type: 'new_order' };
        for (const [k, v] of Object.entries(map)) {
          if (v != null && typeof v !== 'object') fields[k] = String(v);
        }
        // The socket sends `items` as an array; the card reads the count and a
        // JSON list, as the push carries them, or it shows "—" for items.
        const items = Array.isArray(map['items']) ? (map['items'] as Record<string, unknown>[]) : [];
        if (items.length > 0) {
          fields.itemsCount = String(items.length);
          fields.items = JSON.stringify(
            items.slice(0, 3).map((i) => ({
              name: String(i?.name ?? '').slice(0, 40),
              quantity: Number(i?.quantity) || 1,
              image: String(i?.image ?? ''),
            })),
          );
        }
        void NewOrderOverlayBridge.showOverlay(fields).then((shown) =>
          offerLog(`background offer ${this._orderRef(data)} — native card ${shown ? 'shown' : 'unavailable, fallback posted'}`),
        );
      }
      this._newOrderController.add(map);
    };
    socket.on('new_order', onOffer);
    socket.on('new_order_available', onOffer);
    socket.on('order_claimed', (data: unknown) => {
      offerLog(`socket order_claimed ${this._orderRef(data)}`);
      this._orderClaimedController.add(this._asMap(data));
    });
    socket.on('order_deassigned', (data: unknown) => this._orderDeassignedController.add(this._asMap(data)));
    // An admin deleted the order: same handling as being taken off it.
    socket.on('order_deleted', (data: unknown) => this._orderDeassignedController.add(this._asMap(data)));
    socket.on('order_ready', (data: unknown) => this._orderReadyController.add(this._asMap(data)));
    socket.on('order_status_update', (data: unknown) => this._orderStatusUpdateController.add(this._asMap(data)));
    socket.on('location-update', (data: unknown) => this._locationUpdateController.add(this._asMap(data)));
    socket.on('chat:message', (data: unknown) => this._chatMessageController.add(this._asMap(data)));
    socket.on('chat:typing', (data: unknown) => this._chatTypingController.add(this._asMap(data)));

    socket.connect();
  }

  joinTracking(orderId: string): void {
    this._socket?.emit('join-tracking', orderId);
  }

  leaveTracking(orderId: string): void {
    this._socket?.emit('leave-tracking', orderId);
  }

  sendLocationUpdate({
    orderId,
    lat,
    lng,
    userId,
    restaurantId,
    heading,
    speed,
    accuracy,
  }: {
    orderId: string;
    lat: number;
    lng: number;
    userId?: string | null;
    restaurantId?: string | null;
    heading?: number | null;
    speed?: number | null;
    accuracy?: number | null;
  }): void {
    this._socket?.emit('update-location', {
      orderId,
      lat,
      lng,
      ...(userId != null ? { userId } : {}),
      ...(restaurantId != null ? { restaurantId } : {}),
      ...(heading != null ? { heading } : {}),
      ...(speed != null ? { speed } : {}),
      ...(accuracy != null ? { accuracy } : {}),
    });
  }

  sendChatTyping({
    toRole,
    toId,
    conversationId,
    typing,
  }: {
    toRole: string;
    toId?: string | null;
    conversationId: string;
    typing: boolean;
  }): void {
    this._socket?.emit('chat:typing', {
      toRole,
      ...(toId != null ? { toId } : {}),
      conversationId,
      typing,
    });
  }

  // ---------------------------------------------------------- token expiry

  /** Socket.IO's `auth` callback: hands over the latest stored token. */
  private _sendAuth(send: (data: object) => void): void {
    void (async () => {
      let token: string | null | undefined;
      try {
        token = await this._readAccessToken?.();
      } catch {
        // Storage hiccup — fall back to the token we were given.
      }
      if (token == null || token.length === 0) token = this._fallbackToken;
      send({ token });
    })();
  }

  /** The backend refuses with `AUTH_MISSING` / `AUTH_INVALID`. */
  private _isAuthError(error: unknown): boolean {
    const text = `${error instanceof Error ? error.message : error}`.toUpperCase();
    return text.includes('AUTH_INVALID') || text.includes('AUTH_MISSING') || text.includes('UNAUTHORIZED');
  }

  private _recoverAuth(socket: Socket): void {
    if (this._authRecovery != null) return;
    this._authRecovery = this._doRecoverAuth(socket).finally(() => {
      this._authRecovery = null;
    });
  }

  private async _doRecoverAuth(socket: Socket): Promise<void> {
    const refresh = this._refreshAccessToken;
    if (refresh == null) return;
    if (this._authRecoveries >= SocketService._maxAuthRecoveries) {
      offerLog('socket auth refused again after refresh — giving up');
      return;
    }
    this._authRecoveries++;

    let renewed: boolean | null | undefined;
    try {
      renewed = await refresh();
    } catch {
      renewed = null;
    }
    // Logged out (or reconnected afresh) while the refresh was in flight.
    if (this._socket !== socket) return;

    if (renewed === true) {
      offerLog('socket token renewed — reconnecting');
      if (!socket.connected) socket.connect();
      return;
    }
    if (renewed === false) {
      // Refresh token refused: the session is over. Stay down quietly; the
      // HTTP layer signs the rider out on its next call.
      offerLog('socket session ended — staying down');
      return;
    }
    // Server unreachable: not a verdict on the session. Try again shortly.
    this._authRecoveries--;
    if (this._authRetryTimer) clearTimeout(this._authRetryTimer);
    this._authRetryTimer = setTimeout(() => {
      if (this._socket === socket && !socket.connected) socket.connect();
    }, 15000);
  }

  disconnect(): void {
    if (this._authRetryTimer) clearTimeout(this._authRetryTimer);
    this._authRetryTimer = null;
    this._authRecoveries = 0;
    if (this._socket) {
      this._socket.removeAllListeners();
      this._socket.disconnect();
    }
    this._socket = null;
  }

  dispose(): void {
    this.disconnect();
    this._newOrderController.close();
    this._orderClaimedController.close();
    this._orderDeassignedController.close();
    this._orderReadyController.close();
    this._orderStatusUpdateController.close();
    this._locationUpdateController.close();
    this._chatMessageController.close();
    this._chatTypingController.close();
    this._connectionController.close();
  }

  private _asMap(data: unknown): Json {
    if (data != null && typeof data === 'object' && !Array.isArray(data)) return data as Json;
    return {};
  }

  /**
   * Just enough of an event to follow one order through the log without
   * dumping a whole payload on every emit.
   */
  private _orderRef(data: unknown): string {
    const map = this._asMap(data);
    if (Object.keys(map).length === 0) return `(unreadable payload: ${data})`;
    const id = map['orderMongoId'] ?? map['_id'] ?? map['orderId'];
    return `${map['orderDisplayId'] ?? map['orderNumber'] ?? ''} id=${id}`;
  }
}

export const socketServiceProvider = Provider<SocketService>((ref) => {
  // Read lazily (not watched) so a rebuild elsewhere never tears down the
  // socket. Each handshake reads the stored token; a refused one is renewed
  // through the HTTP layer's own single-flight refresh.
  const service = new SocketService({
    readAccessToken: () => ref.read(tokenStorageProvider).getAccessToken(),
    refreshAccessToken: () => ref.read(authInterceptorProvider).refreshAccessToken(),
  });
  ref.onDispose(() => service.dispose());
  return service;
});

/**
 * Order status changes as a provider, so widgets can `ref.listen` them
 * without owning a subscription.
 */
export const orderStatusUpdateProvider = StreamProvider<Json>((ref) => {
  return ref.watch(socketServiceProvider).onOrderStatusUpdate;
});
