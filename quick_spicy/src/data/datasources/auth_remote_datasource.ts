import { ApiConfig, ApiPaths } from '../../core/config/api_config';
import type { ApiClient } from '../../core/network/api_client';
import type { OtpRequest } from '../../domain/repository/auth_repository';
import { AuthSession } from '../models/auth_session';
import { UserModel } from '../models/user_model';

function isMap(v: unknown): v is Record<string, any> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/** Mime type for a picked image, from its extension (Dio's MultipartFile.fromFile sends octet-stream; the server sniffs). */
function mimeFor(path: string): string {
  const ext = (path.split('?')[0].split('.').pop() ?? '').toLowerCase();
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'heic':
      return 'image/heic';
    case 'heif':
      return 'image/heif';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    default:
      return 'application/octet-stream';
  }
}

/**
 * Thin transport layer for `/food/auth` and the profile half of `/food/user`.
 *
 * No business logic here — it maps endpoints to models and lets [ApiClient]
 * throw typed failures upward.
 */
export class AuthRemoteDataSource {
  constructor(private readonly _client: ApiClient) {}

  /**
   * `POST /food/auth/user/request-otp` — phone is digits only, 8–15 chars.
   *
   * `devOtp` is set when the backend is in dev mode (it echoes `otp` in the
   * payload). Used to prefill the field on staging builds.
   */
  async requestOtp(phone: string): Promise<OtpRequest> {
    const data = await this._client.post<Record<string, any>>(ApiPaths.requestOtp, {
      body: { phone },
      auth: false,
    });
    return {
      devOtp: data['otp'] != null ? `${data['otp']}` : null,
      // Only an explicit false skips the OTP screen; older servers send nothing.
      otpRequired: data['otpRequired'] !== false,
    };
  }

  /** `POST /food/auth/user/verify-otp` — creates the account if it's new. */
  async verifyOtp({
    phone,
    otp,
    name,
    referralCode,
    fcmToken,
  }: {
    phone: string;
    otp: string;
    name?: string | null;
    referralCode?: string | null;
    fcmToken?: string | null;
  }): Promise<AuthSession> {
    const body: Record<string, any> = { phone, otp };
    if (name != null && name.trim().length > 0) body['name'] = name.trim();
    if (referralCode != null && referralCode.length > 0) body['ref'] = referralCode;
    if (fcmToken != null && fcmToken.length > 0) {
      body['fcmToken'] = fcmToken;
      body['platform'] = 'mobile';
    }
    const data = await this._client.post<Record<string, any>>(ApiPaths.verifyOtp, {
      body,
      auth: false,
    });
    return AuthSession.fromJson(data);
  }

  /** `GET /food/user/profile` → `{ user }` */
  async getProfile(): Promise<UserModel> {
    return UserModel.fromJson(await this.getProfileJson());
  }

  /**
   * The profile exactly as the server sent it — kept on the device so the app
   * can open signed in while offline.
   */
  async getProfileJson(): Promise<Record<string, any>> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.profile);
    return data['user'] as Record<string, any>;
  }

  /** `PATCH /food/user/profile` — every field optional. */
  async updateProfile(payload: Record<string, any>): Promise<UserModel> {
    const data = await this._client.patch<Record<string, any>>(ApiPaths.profile, { body: payload });
    return UserModel.fromJson(data['user'] as Record<string, any>);
  }

  /**
   * `POST /food/user/profile/profile-image` — multipart, field name `file`.
   *
   * The server stores the file and writes the resulting URL to the user's
   * profileImage, returning it. This is the ONLY way to set an avatar: the
   * profile PATCH takes a URL, so handing it a local device path just stored a
   * string that no client could ever load.
   */
  async uploadProfileImage(filePath: string): Promise<string> {
    const form = new FormData();
    const uri = filePath.startsWith('/') ? `file://${filePath}` : filePath;
    const name = filePath.split('/').pop() || 'image.jpg';
    // RN: FormData file parts are { uri, name, type } objects.
    form.append('file', { uri, name, type: mimeFor(filePath) } as any);
    const data = await this._client.post<Record<string, any>>(ApiPaths.profileImage, {
      body: form,
    });
    const rawUrl = data['profileImage'] ?? (isMap(data['user']) ? data['user']['profileImage'] : null);
    const url = rawUrl != null ? `${rawUrl}` : null;
    if (url == null || url.length === 0) {
      throw new Error('Upload succeeded but returned no image URL');
    }
    // The server returns a RELATIVE path (/uploads/...) whenever no absolute
    // upload base URL is configured, so nginx can serve it per environment.
    // UserModel.fromJson already resolves it on read; without doing the same here
    // the optimistic UI update would hold a path the image view cannot load, and
    // the new photo would only appear after a full profile refetch.
    return ApiConfig.resolveMedia(url);
  }

  /** `DELETE /food/user/profile` — permanently deletes the account. */
  async deleteAccount(): Promise<void> {
    await this._client.delete<any>(ApiPaths.profile);
  }

  /**
   * `POST /food/auth/logout` — invalidates the refresh token server-side and
   * unregisters the push token. Best-effort: the caller clears local state
   * regardless of the outcome.
   */
  async logout({ refreshToken, fcmToken }: { refreshToken?: string | null; fcmToken?: string | null } = {}): Promise<void> {
    const body: Record<string, any> = { refreshToken: refreshToken ?? null };
    if (fcmToken != null && fcmToken.length > 0) {
      body['fcmToken'] = fcmToken;
      body['platform'] = 'mobile';
    }
    await this._client.post<any>(ApiPaths.logout, { body });
  }
}
