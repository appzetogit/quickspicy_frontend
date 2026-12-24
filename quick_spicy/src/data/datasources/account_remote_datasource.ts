import { ApiConfig, ApiPaths } from '../../core/config/api_config';
import { ApiClient } from '../../core/network/api_client';
import type { TokenStorage } from '../../core/storage/token_storage';
import { orderRewardFromApi, type OrderReward } from '../models/order_reward';
import type { UserModel } from '../models/user_model';
import {
  AppNotification,
  CashbackHistory,
  CashbackSettings,
  ReferralDetails,
  RefundHistory,
  WalletModel,
} from '../models/wallet_model';

function isMap(v: unknown): v is Record<string, any> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Wallet, referrals, notification inbox and FCM registration — the
 * account-scoped endpoints under `/food/user`, `/food/notifications` and
 * `/fcm-tokens`. All Bearer-only.
 */
export class AccountRemoteDataSource {
  constructor(
    private readonly _client: ApiClient,
    private readonly _tokens: TokenStorage,
  ) {}

  // -------------------------------------------------------- order rewards

  async getOrderRewards(): Promise<{ rewards: OrderReward[]; popup: OrderReward | null }> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.orderRewards);
    const rewards = (Array.isArray(data['rewards']) ? data['rewards'] : []).filter(isMap).map(orderRewardFromApi);
    return { rewards, popup: isMap(data['popup']) ? orderRewardFromApi(data['popup']) : null };
  }

  /** The popup was closed; the server keeps it from coming back on any phone. */
  async markOrderRewardSeen(id: string): Promise<void> {
    await this._client.post<Record<string, any>>(`${ApiPaths.orderRewards}/${id}/seen`, { body: {} });
  }

  // --------------------------------------------------------------- wallet

  async getWallet(): Promise<WalletModel> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.wallet, {
      cacheTtl: ApiClient.keepForOffline,
    });
    const wallet = data['wallet'];
    return WalletModel.fromApi(isMap(wallet) ? wallet : data);
  }

  /** Creates a Razorpay order for a top-up. `amount` in the response is paise. */
  async createTopupOrder(amount: number): Promise<Record<string, any>> {
    const data = await this._client.post<Record<string, any>>(`${ApiPaths.wallet}/topup/order`, {
      body: { amount },
    });
    // Cashfree when the admin picked it: { gateway: 'cashfree', cashfree: { orderId, paymentSessionId, environment } }.
    if (data['paymentGateway'] === 'cashfree' && isMap(data['cashfree'])) {
      return { gateway: 'cashfree', cashfree: data['cashfree'] };
    }
    const rz = data['razorpay'];
    return isMap(rz) ? rz : {};
  }

  /**
   * Idempotent — re-verifying a completed top-up returns the wallet unchanged
   * rather than double-crediting.
   */
  async verifyTopup({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    amount,
    cashfreeOrderId,
  }: {
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
    amount: number;
    cashfreeOrderId?: string;
  }): Promise<WalletModel> {
    const data = await this._client.post<Record<string, any>>(`${ApiPaths.wallet}/topup/verify`, {
      body: {
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
        amount,
        ...(cashfreeOrderId ? { cashfreeOrderId } : {}),
      },
    });
    const wallet = data['wallet'];
    return WalletModel.fromApi(isMap(wallet) ? wallet : data);
  }

  async getCashbackHistory({ page = 1, limit = 20 }: { page?: number; limit?: number } = {}): Promise<CashbackHistory> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.cashbackHistory, {
      query: { page, limit },
      cacheTtl: ApiClient.keepForOffline,
    });
    return CashbackHistory.fromApi(data);
  }

  async getRefundHistory({ page = 1, limit = 20 }: { page?: number; limit?: number } = {}): Promise<RefundHistory> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.refundHistory, {
      query: { page, limit },
      cacheTtl: ApiClient.keepForOffline,
    });
    return RefundHistory.fromApi(data);
  }

  /**
   * No auth required, but the shared client attaches the token when a
   * session exists — harmless either way.
   */
  async getCashbackSettings(): Promise<CashbackSettings> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.cashbackSettings, {
      auth: false,
      cacheTtl: ApiClient.keepForOffline,
    });
    return CashbackSettings.fromApi(data);
  }

  // ------------------------------------------------------------ referrals

  async getReferralDetails(): Promise<ReferralDetails> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.referralDetails, {
      cacheTtl: ApiClient.keepForOffline,
    });
    return ReferralDetails.fromApi(data);
  }

  /** `POST /food/user/referrals/apply` — a friend's code, before the first order. */
  async applyReferralCode(code: string): Promise<void> {
    await this._client.post<Record<string, any>>(ApiPaths.referralApply, { body: { code } });
  }

  // -------------------------------------------------------- notifications

  async getInbox({ page = 1, limit = 20 }: { page?: number; limit?: number } = {}): Promise<{
    items: AppNotification[];
    unreadCount: number;
    totalPages: number;
  }> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.notificationInbox, {
      query: { page, limit },
    });
    const items = ((Array.isArray(data['items']) ? data['items'] : []) as unknown[])
      .filter(isMap)
      .map((e) => AppNotification.fromApi(e));
    // Notifications use `pagination`, unlike orders (`meta`) and restaurants
    // (flat `total`). Three envelopes exist across this API.
    const pagination: Record<string, any> = isMap(data['pagination']) ? data['pagination'] : {};
    return {
      items,
      unreadCount: typeof data['unreadCount'] === 'number' ? Math.trunc(data['unreadCount']) : 0,
      totalPages: typeof pagination['totalPages'] === 'number' ? Math.trunc(pagination['totalPages']) : 1,
    };
  }

  async markRead(id: string): Promise<void> {
    await this._client.patch<any>(`${ApiPaths.notificationInbox.replace(/\/inbox/g, '')}/${id}/read`);
  }

  async markAllRead(): Promise<void> {
    await this._client.patch<any>(`${ApiPaths.notificationInbox}/read-all`);
  }

  async deleteNotification(id: string): Promise<void> {
    await this._client.delete<any>(`${ApiPaths.notificationInbox.replace(/\/inbox/g, '')}/${id}`);
  }

  async clearInbox(): Promise<void> {
    await this._client.delete<any>(`${ApiPaths.notificationInbox}/all`);
  }

  // ------------------------------------------------------------ fcm token

  /** Mobile variant — POST /api/v1/fcm-tokens/mobile/save */
  async saveFcmToken(token: string, { user }: { user?: UserModel | null } = {}): Promise<boolean> {
    const url = `${ApiConfig.baseUrl}${ApiPaths.fcmSaveMobile}`;
    const jwt = await this._tokens.accessToken;
    const bodyMap = { token };
    const headersStr = `Authorization: Bearer ${jwt ?? 'NULL'}, Content-Type: application/json`;
    const authHeaderStr = `Bearer ${jwt ?? 'NULL'}`;

    // Step 4: Login details
    if (user != null) {
      console.log(`[FCM] Logged In User Details:
User ID: ${user.id}
JWT Token: ${jwt ?? 'NULL'}
Phone Number: ${user.phone}`);
    }

    // Step 5: Backend Request details
    console.log(`[FCM] Sending token to backend...
Request URL: POST ${url}
Headers: ${headersStr}
Authorization Header: ${authHeaderStr}
Body: ${JSON.stringify(bodyMap)}
Token: ${token}`);

    if (jwt == null || jwt.length === 0) {
      console.log(`[FCM] Authorization Failed
JWT Token: NULL
Expiry: N/A
Current User: ${user?.id ?? 'Guest'}`);
    }

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (jwt != null && jwt.length > 0) headers['Authorization'] = `Bearer ${jwt}`;
      const res = await this._client.raw.post(ApiPaths.fcmSaveMobile, bodyMap, { headers });

      const statusCode = res.status ?? 0;
      const responseBody = JSON.stringify(res.data);
      const responseHeaders = JSON.stringify(res.headers);

      // Step 6: Backend Response
      console.log(`[FCM] Backend Response:
Status Code: ${statusCode}
Response Body: ${responseBody}
Headers: ${responseHeaders}`);

      if (statusCode >= 200 && statusCode < 300) {
        // Step 9: Success log
        console.log('[FCM] FCM Token Saved Successfully');
        return true;
      } else {
        // Step 8: Authorization check
        if (statusCode === 401 || statusCode === 403) {
          console.log(`[FCM] Authorization Failed
JWT Token: ${jwt ?? 'NULL'}
Expiry: N/A
Current User: ${user?.id ?? 'Guest'}`);
        }

        // Step 7: Request Failure log
        console.log(`[FCM] ERROR Saving Token
Exception: HTTP ${statusCode}
StackTrace: N/A
Response Body: ${responseBody}
Status Code: ${statusCode}`);
        return false;
      }
    } catch (e) {
      // Step 7: Exception log
      console.log(`[FCM] ERROR Saving Token
Exception: ${e}
StackTrace: ${(e as Error)?.stack ?? 'N/A'}
Response Body: N/A
Status Code: 500`);
      return false;
    }
  }

  async removeFcmToken(token: string): Promise<void> {
    await this._client.delete<any>(ApiPaths.fcmRemove, {
      body: { token, platform: 'mobile' },
    });
  }
}
