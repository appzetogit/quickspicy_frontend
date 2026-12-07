import { io, type Socket } from 'socket.io-client';

import { AppConstants } from '../../config/constants/app_constants';
import { tokenRefresherProvider, type TokenRefresher } from '../network/dio_client';
import { tokenStorageProvider } from '../providers/core_providers';
import { Provider, StreamController, StreamProvider, type Ref } from '../state/riverpod';

type Json = Record<string, any>;
type Handler = (data: any) => void;

/**
 * Thin wrapper around the Socket.IO connection used for live restaurant
 * events (`new_order`, `order_status_update`, ...). The server auto-joins
 * the `restaurant:<id>` room on connect based on the JWT role/id — see
 * `Backend/src/config/socket.js`.
 */
export class SocketService {
  constructor(private readonly _ref: Ref) {}

  private _socket: Socket | null = null;

  /**
   * Every handler registered, so one added before the socket exists (connect
   * is async: it waits for the token) is attached once it does. Screens call
   * connect() and on() back to back, and on() used to hit a null socket and
   * do nothing, which is why chat needed a refresh to show new messages.
   */
  private readonly _handlers = new Map<string, Handler[]>();

  /** The token read at connect — used only if storage has none later. */
  private _fallbackToken: string | null = null;

  /** Single-flight: one refused handshake renews the token once. */
  private _authRecovery: Promise<void> | null = null;

  /**
   * Refusals within a minute despite a fresh token, so a server that keeps
   * refusing a valid token can't spin us in a loop. Counted by time rather
   * than reset on `connect`: screens call `off('connect')`, which would
   * strip a reset handler.
   */
  private _authRecoveries = 0;
  private _lastAuthRecovery: number | null = null;
  private static readonly _maxAuthRecoveries = 3;

  private _authRetryTimer: ReturnType<typeof setTimeout> | null = null;

  async connect(): Promise<void> {
    const existing = this._socket;
    if (existing != null) {
      // A socket the server refused (expired token) is destroyed and never
      // retries on its own. Re-open the same socket — its handlers survive —
      // and the handshake picks up the latest stored token.
      if (!existing.connected && !existing.active) existing.connect();
      return;
    }
    const token = await this._ref.read(tokenStorageProvider).accessToken;
    if (token == null || token.length === 0) return;
    // Another connect() may have finished while the token was being read.
    if (this._socket != null) return;
    this._fallbackToken = token;

    const socket = io(AppConstants.socketUrl, {
      // Polling first, then upgrade. websocket-only fails silently behind a
      // proxy that won't upgrade, and new orders would then arrive by FCM
      // only — a restaurant missing orders with no visible error.
      transports: ['polling', 'websocket'],
      path: '/socket.io/',
      // Token as a callback: Socket.IO calls it on every handshake, including
      // each automatic reconnect, so a reconnect never presents the copy read
      // here, which expires after 15 minutes.
      auth: (send) => this._sendAuth(send),
      autoConnect: true,
      reconnection: true,
    });
    this._socket = socket;

    // The server refuses an expired token and Socket.IO never retries a
    // refusal — renew the token and reconnect, or new orders and chat stop.
    socket.on('connect_error', (e: unknown) => {
      console.log(`[Socket] connect_error: ${String((e as any)?.message ?? e)}`);
      if (this._isAuthError(e)) this._recoverAuth(socket);
    });
    socket.on('connect', () => console.log(`[Socket] connected ${socket.id ?? ''}`));
    socket.on('disconnect', (reason: string) => console.log(`[Socket] disconnected: ${reason}`));
    socket.onAny((event: string) => console.log(`[Socket] event: ${event}`));

    this._handlers.forEach((handlers, event) => {
      for (const handler of handlers) {
        this._socket?.on(event, handler);
      }
    });

    this._socket?.connect();

    // No manual reconnect on disconnect: reconnection: true already handles
    // it with backoff, and doing both raced into a reconnect storm.
  }

  on(event: string, handler: Handler): void {
    let list = this._handlers.get(event);
    if (list == null) {
      list = [];
      this._handlers.set(event, list);
    }
    list.push(handler);
    this._socket?.on(event, handler);
  }

  /**
   * With [handler], removes only that one, so a screen closing does not take
   * down another listener on the same event. Without it, removes them all.
   */
  off(event: string, handler?: Handler): void {
    if (handler == null) {
      this._handlers.delete(event);
      this._socket?.off(event);
    } else {
      const list = this._handlers.get(event);
      const i = list?.indexOf(handler) ?? -1;
      if (list != null && i >= 0) list.splice(i, 1);
      this._socket?.off(event, handler);
    }
  }

  emit(event: string, data: any): void {
    this._socket?.emit(event, data);
  }

  // ---------------------------------------------------------- token expiry

  /** Socket.IO's `auth` callback: hands over the latest stored token. */
  private _sendAuth(send: (data: object) => void): void {
    void (async () => {
      let token: string | null | undefined;
      try {
        token = await this._ref.read(tokenStorageProvider).accessToken;
      } catch {
        // Storage hiccup — fall back to the token read at connect.
      }
      if (token == null || token.length === 0) token = this._fallbackToken;
      send({ token });
    })();
  }

  /** The backend refuses with `AUTH_MISSING` / `AUTH_INVALID`. */
  private _isAuthError(error: unknown): boolean {
    const text = String(error).toUpperCase();
    return text.includes('AUTH_INVALID') || text.includes('AUTH_MISSING') || text.includes('UNAUTHORIZED');
  }

  private _recoverAuth(socket: Socket): void {
    if (this._authRecovery != null) return;
    this._authRecovery = this._doRecoverAuth(socket).finally(() => {
      this._authRecovery = null;
    });
  }

  private async _doRecoverAuth(socket: Socket): Promise<void> {
    const now = Date.now();
    const last = this._lastAuthRecovery;
    if (last == null || now - last > 60 * 1000) {
      this._authRecoveries = 0;
    }
    if (this._authRecoveries >= SocketService._maxAuthRecoveries) return;
    this._authRecoveries++;
    this._lastAuthRecovery = now;

    let refresher: TokenRefresher;
    let renewed = false;
    try {
      refresher = this._ref.read(tokenRefresherProvider);
      renewed = await refresher.refresh();
    } catch {
      return; // Provider torn down (app closing) — nothing to reconnect.
    }
    // Logged out (or replaced) while the refresh was in flight.
    if (this._socket !== socket) return;

    if (renewed) {
      if (!socket.connected) socket.connect();
      return;
    }
    // Refresh token refused: the session is over. Stay down quietly; the HTTP
    // layer signs the restaurant out on its next call.
    if (!refresher.lastRefreshUnreachable) return;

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
    this._socket?.disconnect();
    this._socket?.removeAllListeners();
    this._socket = null;
  }
}

export const socketServiceProvider = Provider<SocketService>((ref) => {
  const service = new SocketService(ref);
  ref.onDispose(() => service.disconnect());
  return service;
});

/**
 * Sink for orders cancelled elsewhere — by support from the admin panel, or
 * by the customer.
 *
 * Fed by `LiveOrdersController`, which already owns the `order_status_update`
 * handler. A second listener cannot simply be registered alongside it because
 * [SocketService.off] clears every handler for an event, so the first dispose
 * would silently take the other one down with it.
 */
export const orderCancelledBusProvider = Provider<StreamController<Json>>((ref) => {
  const controller = new StreamController<Json>();
  ref.onDispose(() => controller.close());
  return controller;
});

export const orderCancelledProvider = StreamProvider<Json>((ref) => {
  return ref.watch(orderCancelledBusProvider).stream;
});
