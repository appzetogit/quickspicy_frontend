import axios, { type AxiosInstance } from 'axios';

import { Provider } from '../../../core/state/riverpod';
import { Result, AppError, CashLimitError, NetworkError, AutoOfflineError, PhotoRequiredError } from '../../../core/error/result';
import { ApiEndpoints } from '../../../core/network/api_endpoints';
import { dioProvider } from '../../../core/network/dio_client';
import { DeliveryPartner } from '../../auth/data/models/delivery_partner';

/** [askNow]: today's photo is still missing. [required]: and there is no going online without it. */
export type DutyPhotoStatus = { askNow: boolean; required: boolean };

export class ProfileRepository {
  constructor(private readonly _dio: AxiosInstance) {}

  updateProfile(fields: Record<string, any>): Promise<Result<DeliveryPartner, AppError>> {
    return this._patch(ApiEndpoints.profile, fields);
  }

  updateProfileDetails(fields: Record<string, any>): Promise<Result<DeliveryPartner, AppError>> {
    return this._patch(ApiEndpoints.profileDetails, fields);
  }

  updateBankDetails({
    accountHolderName,
    accountNumber,
    ifscCode,
    bankName,
    upiId,
  }: {
    accountHolderName: string;
    accountNumber: string;
    ifscCode: string;
    bankName: string;
    upiId?: string | null;
  }): Promise<Result<DeliveryPartner, AppError>> {
    return this._patch(ApiEndpoints.profileBankDetails, {
      // The shape the server reads (delivery.service.js). Flat keys like
      // `bankAccountNumber` were ignored — nothing was saved, yet the call
      // still came back successful.
      documents: {
        bankDetails: {
          accountHolderName,
          accountNumber,
          ifscCode,
          bankName,
          ...(upiId != null ? { upiId } : {}),
        },
      },
    });
  }

  /**
   * PATCH /food/delivery/profile as multipart: the text fields plus the photo
   * as the `profilePhoto` file (multer field on that route). Replaces the
   * base64 JSON upload, which a camera photo pushed past express.json's 100 kB
   * body limit ("request entity too large").
   */
  async updateProfileWithPhoto(
    fields: Record<string, string>,
    photoUri: string | null,
  ): Promise<Result<DeliveryPartner, AppError>> {
    try {
      const form = new FormData();
      Object.entries(fields).forEach(([k, v]) => form.append(k, v));
      if (photoUri != null) {
        const name = photoUri.split('/').pop() || 'profile.jpg';
        const ext = (name.split('.').pop() ?? 'jpg').toLowerCase();
        form.append('profilePhoto', {
          uri: photoUri,
          name,
          type: ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg',
        } as any);
      }
      const res = await this._dio.patch(ApiEndpoints.profile, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const body = res.data['data'] as Record<string, any>;
      const user = body['user'] ?? body['partner'] ?? body;
      return Result.success(DeliveryPartner.fromJson(user as Record<string, any>));
    } catch (e) {
      return Result.failure(this._mapError(e));
    }
  }

  updateAvailability(
    isOnline: boolean,
    { lat, lng, ping = false }: { lat?: number | null; lng?: number | null; ping?: boolean } = {},
  ): Promise<Result<DeliveryPartner, AppError>> {
    return this._patch(ApiEndpoints.availability, {
      status: isOnline ? 'online' : 'offline',
      // True for the phone reporting its position, false for the rider's own
      // tap: after the night's automatic offline only the tap counts.
      ping,
      // Backend reads `latitude`/`longitude` (DELIVERY_API_SPEC.md §3) — `lat`/`lng`
      // are silently ignored, leaving lastLat/lastLng unset and the partner
      // invisible to dispatch's nearby-partner radius search.
      ...(lat != null ? { latitude: lat } : {}),
      ...(lng != null ? { longitude: lng } : {}),
    });
  }

  async deleteAccount(): Promise<Result<void, AppError>> {
    try {
      await this._dio.delete(ApiEndpoints.deleteAccount);
      return Result.success(undefined);
    } catch (e) {
      return Result.failure(this._mapError(e));
    }
  }

  /**
   * Returns no partner: the backend route is still a stub that replies
   * `{success, message}` with no `data` key (delivery.routes.js:95). Typing it
   * as `void` keeps this from throwing on a null cast if it ever gets wired up.
   */
  async reverify(formData: FormData): Promise<Result<void, AppError>> {
    try {
      await this._dio.post(ApiEndpoints.reverify, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return Result.success(undefined);
    } catch (e) {
      return Result.failure(this._mapError(e));
    }
  }

  /**
   * Uploads or replaces the rider's UPI QR code — the image customers and the
   * company can scan to pay them. Multipart: the server reads the file field
   * `upiQrCode` on the bank-details route.
   */
  async uploadUpiQrCode(filePath: string): Promise<Result<DeliveryPartner, AppError>> {
    try {
      const form = new FormData();
      const name = filePath.split('/').pop() || 'upi_qr.jpg';
      const ext = (name.split('.').pop() ?? 'jpg').toLowerCase();
      form.append('upiQrCode', {
        uri: filePath,
        name,
        type: ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg',
      } as any);
      const res = await this._dio.patch(ApiEndpoints.profileBankDetails, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const body = res.data['data'] as Record<string, any>;
      const user = body['user'] ?? body['partner'] ?? body;
      return Result.success(DeliveryPartner.fromJson(user as Record<string, any>));
    } catch (e) {
      return Result.failure(this._mapError(e));
    }
  }

  private _patch(path: string, data: Record<string, any>): Promise<Result<DeliveryPartner, AppError>> {
    return this._send(path, data);
  }

  /** Whether today's live photo is needed before going online. */
  async getDutyPhotoStatus(): Promise<Result<DutyPhotoStatus, AppError>> {
    try {
      const data = (await this._dio.get(ApiEndpoints.dutyPhoto)).data['data'] ?? {};
      return Result.success({ askNow: data['askNow'] === true, required: data['required'] === true });
    } catch (e) {
      return Result.failure(this._mapError(e));
    }
  }

  async uploadDutyPhoto(
    photo: { uri: string; mimeType?: string | null },
    at: { lat: number; lng: number } | null,
  ): Promise<Result<void, AppError>> {
    try {
      const type = photo.mimeType === 'image/png' || photo.mimeType === 'image/webp' ? photo.mimeType : 'image/jpeg';
      const form = new FormData();
      form.append('photo', { uri: photo.uri, name: `duty.${type.split('/')[1]}`, type } as any);
      if (at != null) {
        form.append('lat', String(at.lat));
        form.append('lng', String(at.lng));
      }
      // A photo on a slow connection needs longer than an ordinary call.
      await this._dio.post(ApiEndpoints.dutyPhoto, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 90000,
      });
      return Result.success(undefined);
    } catch (e) {
      return Result.failure(this._mapError(e));
    }
  }

  private async _send(
    path: string,
    data: Record<string, any>,
    { post = false }: { post?: boolean } = {},
  ): Promise<Result<DeliveryPartner, AppError>> {
    try {
      const res = post ? await this._dio.post(path, data) : await this._dio.patch(path, data);
      const body = res.data['data'] as Record<string, any>;
      // Most profile routes reply `{ user }`; the photo route replies `{ partner }`.
      const user = body['user'] ?? body['partner'] ?? body;
      return Result.success(DeliveryPartner.fromJson(user as Record<string, any>));
    } catch (e) {
      return Result.failure(this._mapError(e));
    }
  }

  /** Dart only caught DioException; anything else (a parse bug) still throws. */
  private _mapError(e: unknown): AppError {
    if (!axios.isAxiosError(e)) throw e;
    const responseData: any = e.response?.data;
    const isMap = responseData != null && typeof responseData === 'object' && !Array.isArray(responseData);
    if (isMap && responseData['code'] === 'CASH_LIMIT') {
      const d: Record<string, any> =
        responseData['details'] != null && typeof responseData['details'] === 'object' ? responseData['details'] : {};
      const n = (v: unknown): number => {
        const s = `${v ?? ''}`.trim();
        const parsed = s === '' ? NaN : Number(s);
        return Number.isNaN(parsed) ? 0 : parsed;
      };
      return new CashLimitError(`${responseData['message'] ?? 'Deposit your cash in hand to go online.'}`, {
        cashInHand: n(d['cashInHand']),
        limit: n(d['limit']),
        minimumDeposit: n(d['minimumDeposit']),
      });
    }
    if (isMap && responseData['code'] === 'RIDER_PHOTO_REQUIRED') {
      return new PhotoRequiredError(`${responseData['message'] ?? 'Take your photo to go online.'}`);
    }
    if (isMap && responseData['code'] === 'RIDER_AUTO_OFFLINE') {
      return new AutoOfflineError(`${responseData['message'] ?? 'You are offline. Go online again to get orders.'}`);
    }
    const message = isMap
      ? ((typeof responseData['message'] === 'string' ? responseData['message'] : null) ??
        (typeof responseData['error'] === 'string' ? responseData['error'] : null) ??
        e.message ??
        'Something went wrong')
      : (e.message ?? 'Something went wrong');
    return new NetworkError(message);
  }
}

export const profileRepositoryProvider = Provider<ProfileRepository>((ref) => {
  return new ProfileRepository(ref.read(dioProvider));
});
