import { FutureProvider, Provider } from '../../../core/state/riverpod';
import { catalogRemoteDataSourceProvider } from '../../../di/catalog_providers';

/// A coupon from `GET /food/restaurant/offers`.
///
/// The backend prebuilds `title` (e.g. "20% OFF" / "Flat ₹100 OFF"), so the UI
/// renders it verbatim rather than re-deriving copy from discountType/value.
export class CouponModel {
  readonly id: string;
  readonly code: string;
  readonly discountText: string;
  readonly description: string;
  readonly minSpend: number;
  readonly expiryDate: string;

  constructor(p: {
    id: string;
    code: string;
    discountText: string;
    description: string;
    minSpend: number;
    expiryDate: string;
  }) {
    this.id = p.id;
    this.code = p.code;
    this.discountText = p.discountText;
    this.description = p.description;
    this.minSpend = p.minSpend;
    this.expiryDate = p.expiryDate;
  }

  static fromApi(json: Record<string, any>): CouponModel {
    const end = json['endDate'] != null ? String(json['endDate']) : null;
    const min = json['minOrderValue'];
    return new CouponModel({
      id: String(json['id'] ?? json['offerId'] ?? ''),
      code: String(json['couponCode'] ?? ''),
      discountText: String(json['title'] ?? ''),
      description: String(json['restaurantName'] ?? ''),
      minSpend: typeof min === 'number' ? min : 0.0,
      expiryDate: end == null ? '' : end.split('T')[0],
    });
  }
}

/// Live coupon list. Sending the Bearer token (the client attaches it when a
/// session exists) makes the backend drop coupons the user has exhausted.
///
/// Falls back to an empty list on failure — like [restaurantAddonsProvider],
/// a coupon-fetch error must never crash whatever screen is showing the
/// coupon sheet.
export const couponsProvider = FutureProvider<CouponModel[]>(async (ref) => {
  try {
    const offers: Record<string, any>[] = await ref.watch(catalogRemoteDataSourceProvider).getOffers();
    return offers.map((o) => CouponModel.fromApi(o));
  } catch {
    return [];
  }
});

/// Sync view for widgets that just need the current list (empty until loaded).
export const couponsViewModelProvider = Provider<CouponModel[]>((ref) => {
  return ref.watch(couponsProvider).value ?? [];
});
