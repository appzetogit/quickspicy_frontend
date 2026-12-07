import axios from 'axios';
import * as SecureStore from 'expo-secure-store';

import { AppConstants } from '../../config/constants/app_constants';

export const orderAcceptActionId = 'accept_order';
export const orderRejectActionId = 'reject_order';

/**
 * flutter_local_notifications' `NotificationResponse`: which action button
 * was pressed (null for a plain tap) and the payload the notification carried
 * (a JSON string). `id` identifies the notification + action, so the same
 * response arriving through two paths is handled once.
 */
export interface NotificationResponse {
  actionId: string | null;
  payload: string | null;
  id?: string;
}

function _decodePayload(payload: string | null | undefined): Record<string, any> | null {
  if (payload == null || payload.length === 0) return null;
  try {
    const decoded = JSON.parse(payload);
    return decoded != null && typeof decoded === 'object' && !Array.isArray(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

/**
 * Handles taps on the Accept/Reject buttons of the new-order notification.
 *
 * Accept opens the app (`opensAppToForeground: true`). Reject does not —
 * declining should not drag the restaurant out of whatever they were doing.
 * RN: without expo-task-manager there is no headless notification task, so a
 * Reject pressed while the app process is dead is only delivered once the app
 * next runs its response listener.
 *
 * Self-contained on purpose (no Riverpod container, no shared axios client):
 * the access token is read straight from secure storage (the same key
 * `TokenStorage` uses) and the request goes out on a bare, one-off axios.
 */
export async function notificationBackgroundResponseHandler(response: NotificationResponse): Promise<void> {
  const actionId = response.actionId;
  if (actionId !== orderAcceptActionId && actionId !== orderRejectActionId) {
    return;
  }

  const rawOrderId = _decodePayload(response.payload)?.['orderId'];
  const orderId = typeof rawOrderId === 'string' ? rawOrderId : null;
  if (orderId == null || orderId.length === 0) return;

  const orderStatus = actionId === orderAcceptActionId ? 'confirmed' : 'cancelled_by_restaurant';

  try {
    let token = await SecureStore.getItemAsync('access_token');
    if (token == null || token.length === 0) return;

    const dio = axios.create({
      baseURL: AppConstants.baseUrl,
      timeout: 15000,
    });
    try {
      await dio.patch(
        `/food/restaurant/orders/${orderId}/status`,
        { orderStatus },
        { headers: { Authorization: `Bearer ${token}` } },
      );
    } catch (e) {
      // The access token is short-lived and this path has no interceptor to
      // refresh it (unlike the main app's dioProvider) — a token that expired
      // between the push arriving and the button being tapped made this
      // request 401 and silently drop the accept, leaving the order stuck on
      // 'created' so it demanded Accept again once the app opened.
      if (!axios.isAxiosError(e) || e.response?.status !== 401) throw e;
      const refreshToken = await SecureStore.getItemAsync('refresh_token');
      if (refreshToken == null || refreshToken.length === 0) return;
      const refreshResponse = await dio.post('/food/auth/refresh-token', { refreshToken });
      const body = refreshResponse.data;
      const payload =
        body != null && typeof body === 'object' && body['data'] != null ? body['data'] : body;
      token = (payload?.['accessToken'] as string | undefined) ?? null;
      const newRefreshToken = payload?.['refreshToken'] as string | undefined;
      if (token == null || token.length === 0) return;
      await SecureStore.setItemAsync('access_token', token);
      if (newRefreshToken != null && newRefreshToken.length > 0) {
        await SecureStore.setItemAsync('refresh_token', newRefreshToken);
      }
      await dio.patch(
        `/food/restaurant/orders/${orderId}/status`,
        { orderStatus },
        { headers: { Authorization: `Bearer ${token}` } },
      );
    }
  } catch {
    // Best-effort — there is no UI to surface a retry from here. The token
    // read is inside the try: it is a native call and can throw.
  }
}
