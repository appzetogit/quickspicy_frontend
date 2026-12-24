import { ApiPaths } from '../../core/config/api_config';
import { ApiClient } from '../../core/network/api_client';
import type { CartItemModel } from '../models/cart_item_model';
import type { FoodModel } from '../models/food_model';
import { OrderModel } from '../models/order_model';
import { DeliveryFeeBand, OrderCalculation } from '../models/order_pricing';
import { TipConfig } from '../models/tip_config';

function isMap(v: unknown): v is Record<string, any> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

function toInt(v: unknown): number | null {
  return typeof v === 'number' ? Math.trunc(v) : null;
}

/** Dart `int.tryParse`: optional sign + digits only. */
function intTryParse(s: string): number | null {
  const t = s.trim();
  return /^[+-]?\d+$/.test(t) ? parseInt(t, 10) : null;
}

/** Dart `double.tryParse`. */
function doubleTryParse(s: string): number | null {
  const t = s.trim();
  if (t.length === 0) return null;
  const v = Number(t);
  return Number.isNaN(v) ? null : v;
}

/** Transport for cart sync and the order lifecycle. */
export class OrderRemoteDataSource {
  constructor(private readonly _client: ApiClient) {}

  /**
   * The server id of the variant the cart line named.
   *
   * Falls back to the name when the dish has no matching variant — the server
   * will reject it either way, and a wrong id is no worse than the name that
   * was being sent before, whereas an empty string would silently check out at
   * the base price.
   */
  private static _variantIdFor(food: FoodModel, variantName: string): string {
    for (const v of food.variants) {
      if (v.name === variantName || v.id === variantName || v.serverId === variantName) {
        return v.id;
      }
    }
    return variantName;
  }

  /**
   * Item payload shared by `/calculate` and `POST /orders`.
   *
   * `price` is the unit price *including* the chosen variant and add-ons, so
   * the server's subtotal matches what the user was shown. Variant identity
   * travels separately in `variantName` / `variantPrice`, which the order
   * schema records on the line.
   */
  static itemPayload(item: CartItemModel): Record<string, any> {
    const variantName =
      item.selectedVariant != null && item.selectedVariant.length > 0 ? item.selectedVariant : null;
    const hasVariant = variantName != null && variantName.length > 0;
    const variantPrice = hasVariant
      ? item.selectedVariantPrice > 0
        ? item.food.price + item.selectedVariantPrice
        : item.food.price
      : item.food.price;

    const resolvedVariantId = hasVariant ? OrderRemoteDataSource._variantIdFor(item.food, variantName!) : null;

    const out: Record<string, any> = {
      itemId: item.food.id,
      name: item.food.name,
      // The unit price the user was actually shown/charged: base + variant +
      // add-ons. Sending the bare base price here was the bug — the server
      // bills off this field, so a base-only price silently dropped every
      // variant/add-on charge from the order regardless of what `variantPrice`
      // / `addons` below recorded for display.
      price: item.unitPrice,
      quantity: item.quantity,
      itemTotal: item.totalPrice,
      isVeg: item.food.isVeg,
      image: item.food.imageUrl,
    };
    if (hasVariant) {
      out['variantId'] = resolvedVariantId;
      out['variantName'] = variantName;
      out['variantPrice'] = variantPrice;
    }
    if (item.selectedAddons.length > 0) {
      out['addons'] = item.selectedAddons;
      out['addonsPrice'] = item.selectedAddonsPrice;
    }
    if (item.specialInstructions != null && item.specialInstructions.length > 0) {
      out['notes'] = item.specialInstructions;
    }
    return out;
  }

  /** `POST /food/orders/calculate` — the only source of truth for the bill. */
  async calculate({
    items,
    restaurantId,
    deliveryAddressId,
    deliveryPoint,
    zoneId,
    couponCodes = [],
    deliveryMode = 'basic',
    scheduledAt,
    tipAmount,
  }: {
    items: CartItemModel[];
    restaurantId: string;
    deliveryAddressId?: string | null;
    deliveryPoint?: { lat: number; lng: number } | null;
    zoneId?: string | null;
    couponCodes?: string[];
    deliveryMode?: string;
    scheduledAt?: Date | null;
    tipAmount?: number | null;
  }): Promise<OrderCalculation> {
    const payload: Record<string, any> = {
      items: items.map((i) => OrderRemoteDataSource.itemPayload(i)),
      restaurantId,
    };
    if (deliveryAddressId != null) payload['deliveryAddressId'] = deliveryAddressId;
    // Exploring by the phone's location: price against where the phone is,
    // not a saved address that may be in another city. The server prefers
    // these coordinates over any address id.
    if (deliveryAddressId == null && deliveryPoint != null) {
      payload['deliveryAddress'] = {
        location: {
          coordinates: [deliveryPoint.lng, deliveryPoint.lat],
        },
      };
    }
    if (zoneId != null) payload['zoneId'] = zoneId;
    if (couponCodes.length > 0) payload['couponCodes'] = couponCodes;
    payload['deliveryMode'] = deliveryMode;
    if (scheduledAt != null) payload['scheduledAt'] = scheduledAt.toISOString();
    if (tipAmount != null) payload['tipAmount'] = tipAmount;

    // Print Calculate API Request Payload
    console.log(`[CALCULATE API REQUEST] URL: ${ApiPaths.orderCalculate}`);
    console.log(`[CART PAYLOAD] ${JSON.stringify(payload)}`);

    try {
      const data = await this._client.post<Record<string, any>>(ApiPaths.orderCalculate, {
        body: payload,
      });
      console.log('[CALCULATE API RESPONSE] Status: 200/201 SUCCESS');
      console.log(`[CART RESPONSE] ${JSON.stringify(data)}`);
      return OrderCalculation.fromApi(data);
    } catch (e) {
      console.log(`[CALCULATE API ERROR] order_remote_datasource.ts Error: ${e}`);
      console.log(`[CALCULATE API STACKTRACE] ${(e as Error)?.stack ?? ''}`);
      throw e;
    }
  }

  /**
   * `POST /food/orders`. Echo back the exact `pricing` object `/calculate`
   * returned — the server re-validates it.
   *
   * Returns `{ order, razorpay }`; `razorpay` is null for non-gateway methods.
   */
  async placeOrder({
    items,
    restaurantId,
    restaurantName,
    address,
    pricing,
    customerName,
    customerPhone,
    paymentMethod = 'razorpay',
    deliveryMode = 'basic',
    note,
    deliveryInstructions,
    sendCutlery = false,
    zoneId,
    tipAmount,
    recipient,
  }: {
    items: CartItemModel[];
    restaurantId: string;
    restaurantName: string;
    address: Record<string, any>;
    pricing: Record<string, any>;
    customerName: string;
    customerPhone: string;
    paymentMethod?: string;
    deliveryMode?: string;
    note?: string | null;
    deliveryInstructions?: string | null;
    sendCutlery?: boolean;
    zoneId?: string | null;
    tipAmount?: number | null;
    recipient?: { name: string; phone: string } | null;
  }): Promise<Record<string, any>> {
    const payload: Record<string, any> = {
      items: items.map((i) => OrderRemoteDataSource.itemPayload(i)),
      address,
      restaurantId,
      restaurantName,
      customerName,
      customerPhone,
      pricing,
      paymentMethod,
      deliveryMode,
    };
    if (note != null) payload['note'] = note;
    if (deliveryInstructions != null) payload['deliveryInstructions'] = deliveryInstructions;
    payload['sendCutlery'] = sendCutlery;
    if (zoneId != null) payload['zoneId'] = zoneId;
    if (tipAmount != null) payload['tipAmount'] = tipAmount;
    // Ordering for someone else: who receives it. The address above is
    // theirs too, and customerName/customerPhone carry them for servers
    // that do not read this yet.
    if (recipient != null) {
      payload['orderForSomeoneElse'] = true;
      payload['recipient'] = { name: recipient.name, phone: recipient.phone };
    }

    console.log(`[CHECKOUT PAYLOAD] ${JSON.stringify(payload)}`);

    try {
      const res = await this._client.post<Record<string, any>>(ApiPaths.orders, { body: payload });
      console.log(`[CHECKOUT RESPONSE] ${JSON.stringify(res)}`);
      return res;
    } catch (e) {
      console.log(`[CHECKOUT PLACE ORDER ERROR] Error: ${e}`);
      console.log(`[CHECKOUT PLACE ORDER STACKTRACE] ${(e as Error)?.stack ?? ''}`);
      throw e;
    }
  }

  /**
   * `POST /food/orders/verify-payment` — all four fields required.
   *
   * Idempotent: an already-paid order returns success without reprocessing.
   */
  verifyPayment({
    orderId,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    cashfreeOrderId,
  }: {
    orderId: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
    /** A Cashfree order needs only this: the server asks Cashfree. */
    cashfreeOrderId?: string;
  }): Promise<Record<string, any>> {
    return this._client.post<Record<string, any>>(ApiPaths.verifyPayment, {
      body: cashfreeOrderId
        ? { orderId, cashfreeOrderId }
        : {
            orderId,
            razorpayOrderId,
            razorpayPaymentId,
            razorpaySignature,
          },
    });
  }

  /**
   * `GET /food/tips/config` — no auth header. Only an explicit
   * `tipsEnabled: false` hides tipping; a failed call offers the default
   * presets (the server re-checks every tip on /orders/calculate).
   */
  async getTipConfig(): Promise<TipConfig> {
    try {
      const data = await this._client.get<Record<string, any>>(ApiPaths.tipConfig, {
        auth: false,
        cacheTtl: ApiClient.keepForOffline,
      });
      // The client already unwraps `data`; reading it twice found nothing, so the admin's tip settings never applied.
      const config = isMap(data?.['data']) ? data['data'] : data;
      return isMap(config) ? TipConfig.fromJson(config) : TipConfig.fallback();
    } catch (_) {
      return TipConfig.fallback();
    }
  }

  /**
   * Delivery distance bands from `GET /food/admin/fee-settings/public`, for
   * the delivery fee explainer. Empty on failure — the sheet then shows only
   * what the bill itself says.
   */
  async getDeliveryFeeBands(): Promise<DeliveryFeeBand[]> {
    try {
      const data = await this._client.get<Record<string, any>>(ApiPaths.feeSettings, {
        auth: false,
        cacheTtl: ApiClient.keepForOffline,
      });
      const settings = data['feeSettings'] ?? (isMap(data['data']) ? data['data']['feeSettings'] : undefined);
      const ranges = isMap(settings) ? settings['deliveryFeeRanges'] : null;
      const out: DeliveryFeeBand[] = [];
      for (const r of Array.isArray(ranges) ? ranges : []) {
        if (isMap(r)) out.push(DeliveryFeeBand.fromApi(r));
      }
      return out.sort((a, b) => (a.minKm < b.minKm ? -1 : a.minKm > b.minKm ? 1 : 0));
    } catch (_) {
      return [];
    }
  }

  /**
   * Most of one dish a cart line may hold, set by the admin as
   * `maxItemQuantity` in fee settings. 50 until the server sends it.
   */
  async getMaxItemQuantity(): Promise<number> {
    const fallback = 50;
    try {
      const data = await this._client.get<Record<string, any>>(ApiPaths.feeSettings, {
        auth: false,
        cacheTtl: ApiClient.keepForOffline,
      });
      const settings = data['feeSettings'] ?? (isMap(data['data']) ? data['data']['feeSettings'] : undefined);
      const raw = isMap(settings) ? settings['maxItemQuantity'] : '';
      const v = intTryParse(`${raw ?? 'null'}`.split('.')[0]);
      return v == null || v <= 0 ? fallback : v;
    } catch (_) {
      return fallback;
    }
  }

  /**
   * Order total at or above which Cash on Delivery is not offered, set by the
   * admin as `codMaxOrderValue` in fee settings. 2000 until the server sends
   * it; a non-positive value switches the limit off.
   */
  async getCodMaxOrderValue(): Promise<number | null> {
    const fallback = 2000.0;
    try {
      const data = await this._client.get<Record<string, any>>(ApiPaths.feeSettings, {
        auth: false,
        cacheTtl: ApiClient.keepForOffline,
      });
      const settings = data['feeSettings'] ?? (isMap(data['data']) ? data['data']['feeSettings'] : undefined);
      const raw = isMap(settings) ? settings['codMaxOrderValue'] : null;
      if (raw == null) return fallback;
      const v = doubleTryParse(`${raw}`);
      return v == null || v <= 0 ? null : v;
    } catch (_) {
      return fallback;
    }
  }

  /**
   * `POST /food/orders/:orderId/tip` — tips an already-delivered order from
   * the customer's wallet. Callable more than once; amounts add up server-side.
   */
  tipOrder(orderId: string, amount: number): Promise<Record<string, any>> {
    return this._client.post<Record<string, any>>(ApiPaths.orderTip(orderId), {
      body: { tipAmount: amount },
    });
  }

  /**
   * The bill for [orderId] as printable HTML. Only the customer who placed
   * the order may fetch it; anyone else gets a 403.
   */
  getInvoiceHtml(orderId: string): Promise<string> {
    return this._client.getText(ApiPaths.orderInvoiceHtml(orderId));
  }

  /** The same bill as a PDF (`GET /food/orders/:id/invoice.pdf`), base64. */
  getInvoicePdfBase64(orderId: string): Promise<string> {
    return this._client.getBase64(ApiPaths.orderInvoicePdf(orderId));
  }

  /**
   * Call when the user dismisses the Razorpay sheet, so abandoned checkouts
   * don't linger as ghost orders. Only valid while `pending_payment`.
   */
  async discardPendingPayment(orderId: string): Promise<void> {
    await this._client.delete<any>(`${ApiPaths.orderById(orderId)}/pending-payment`);
  }

  getOrder(orderId: string): Promise<Record<string, any>> {
    return this._client.get<Record<string, any>>(ApiPaths.orderById(orderId), {
      cacheTtl: ApiClient.keepForOffline,
    });
  }

  /** Typed single order. `GET /food/orders/:orderId` → `{ order }`. */
  async getOrderModel(orderId: string): Promise<OrderModel> {
    const data = await this.getOrder(orderId);
    const order = data['order'];
    return OrderModel.fromApi(isMap(order) ? order : data);
  }

  /**
   * Live route for the tracking map: `GET /food/orders/:orderId/route`.
   *
   * Returns `{ polyline, distanceKm, durationMins, target, origin, destination }`.
   * The origin is the rider's last known position, resolved server-side — this
   * endpoint takes no coordinates from us. `target` is derived from the order
   * phase ('restaurant' before pickup, 'customer' after), so the polyline is
   * always the leg the rider is actually on.
   */
  getRoute(orderId: string): Promise<Record<string, any>> {
    return this._client.get<Record<string, any>>(`${ApiPaths.orderById(orderId)}/route`);
  }

  /** Handover OTP the customer reads to the rider at the door. */
  async getDropOtp(orderId: string): Promise<string | null> {
    const data = await this._client.get<Record<string, any>>(`${ApiPaths.orderById(orderId)}/drop-otp`);
    return data['otp'] != null ? `${data['otp']}` : null;
  }

  /** `PATCH /food/orders/:orderId/ratings` — restaurantRating is required 1-5. */
  async rateOrder({
    orderId,
    restaurantRating,
    deliveryPartnerRating,
    restaurantComment,
    deliveryPartnerComment,
    itemRatings,
  }: {
    orderId: string;
    restaurantRating?: number | null;
    deliveryPartnerRating?: number | null;
    restaurantComment?: string | null;
    deliveryPartnerComment?: string | null;
    itemRatings?: Record<string, any>[] | null;
  }): Promise<void> {
    // Omitted rather than sent null: each side is rated separately, and
    // the server rejects a payload carrying neither.
    const body: Record<string, any> = {};
    if (restaurantRating != null) body['restaurantRating'] = restaurantRating;
    if (deliveryPartnerRating != null) body['deliveryPartnerRating'] = deliveryPartnerRating;
    if (restaurantComment != null) body['restaurantComment'] = restaurantComment;
    if (deliveryPartnerComment != null) body['deliveryPartnerComment'] = deliveryPartnerComment;
    if (itemRatings != null && itemRatings.length > 0) body['itemRatings'] = itemRatings;
    await this._client.patch<any>(`${ApiPaths.orderById(orderId)}/ratings`, { body });
  }

  /** `GET /food/orders` — `{ data: [...], meta: {...} }` */
  async getOrderModels({
    page = 1,
    limit = 50,
    onCache,
  }: {
    page?: number;
    limit?: number;
    /** Fires at once with the last copy of this page, if any, before the network answers. */
    onCache?: (orders: OrderModel[]) => void;
  } = {}): Promise<{
    orders: OrderModel[];
    totalPages: number;
    totalOrders: number;
    activeCount: number | null;
    pastCount: number | null;
  }> {
    const result = await this.getOrders({
      page,
      limit,
      onCache: onCache == null ? undefined : (cached) => onCache(cached.orders.map((o) => OrderModel.fromApi(o))),
    });
    return {
      orders: result.orders.map((o) => OrderModel.fromApi(o)),
      totalPages: result.totalPages,
      totalOrders: result.totalOrders,
      activeCount: result.activeCount,
      pastCount: result.pastCount,
    };
  }

  async getOrders({
    page = 1,
    limit = 50,
    onCache,
  }: {
    page?: number;
    limit?: number;
    onCache?: (cached: { orders: Record<string, any>[] }) => void;
  } = {}): Promise<{
    orders: Record<string, any>[];
    totalPages: number;
    totalOrders: number;
    activeCount: number | null;
    pastCount: number | null;
  }> {
    const data = await this._client.get<any>(ApiPaths.orders, {
      query: { page, limit },
      cacheTtl: ApiClient.keepForOffline,
      onCache: onCache == null ? undefined : (cached) => onCache({ orders: OrderRemoteDataSource._ordersOf(cached) }),
    });
    return OrderRemoteDataSource._parseOrders(data);
  }

  private static _ordersOf(data: any): Record<string, any>[] {
    const list = Array.isArray(data) ? data : isMap(data) && Array.isArray(data['data']) ? data['data'] : [];
    return (list as unknown[]).filter(isMap);
  }

  private static _parseOrders(data: any): {
    orders: Record<string, any>[];
    totalPages: number;
    totalOrders: number;
    activeCount: number | null;
    pastCount: number | null;
  } {
    if (Array.isArray(data)) {
      const list = (data as unknown[]).filter(isMap);
      return {
        orders: list,
        totalPages: 1,
        totalOrders: list.length,
        activeCount: null,
        pastCount: null,
      };
    }
    const map = data as Record<string, any>;
    const list = (Array.isArray(map['data']) ? (map['data'] as unknown[]) : []).filter(isMap);
    const meta: Record<string, any> = isMap(map['meta']) ? map['meta'] : {};
    const totalOrders = toInt(meta['total']) ?? toInt(meta['totalOrders']) ?? toInt(meta['count']) ?? list.length;
    const activeCount = toInt(meta['activeCount']);
    const pastCount = toInt(meta['pastCount']);

    return {
      orders: list,
      totalPages: toInt(meta['totalPages']) ?? 1,
      totalOrders,
      activeCount,
      pastCount,
    };
  }

  async cancelOrder(orderId: string, { reason }: { reason?: string | null } = {}): Promise<void> {
    const body: Record<string, any> = {};
    if (reason != null) body['reason'] = reason;
    await this._client.patch<any>(`${ApiPaths.orderById(orderId)}/cancel`, { body });
  }

  /**
   * Cross-device cart continuity only — checkout reads the cart you send it,
   * not this. Best-effort by design.
   */
  async syncCart({
    items,
    restaurantId,
    restaurantName,
  }: {
    items: CartItemModel[];
    restaurantId?: string | null;
    restaurantName?: string | null;
  }): Promise<void> {
    const body: Record<string, any> = {
      items: items.map((i) => ({
        itemId: i.food.id,
        name: i.food.name,
        price: i.food.price,
        quantity: i.quantity,
        restaurantId: i.food.restaurantId,
      })),
    };
    if (restaurantId != null) body['restaurantId'] = restaurantId;
    if (restaurantName != null) body['restaurantName'] = restaurantName;
    await this._client.put<any>(ApiPaths.cart, { body });
  }
}
