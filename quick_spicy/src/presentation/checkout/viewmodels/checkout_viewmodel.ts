import { FutureProvider, Notifier, NotifierProvider } from '../../../core/state/riverpod';
import { rupees } from '../../../core/utils/money';
import { orderPlacedSound } from '../../../core/utils/order_placed_sound';
import { Failure, NetworkFailure, ServerFailure, TimeoutFailure } from '../../../core/error/failures';
import type { CartItemModel } from '../../../data/models/cart_item_model';
import type { OrderModel } from '../../../data/models/order_model';
import { MAX_OFFERS, type DeliveryFeeBand, type OrderCalculation, type OrderPricing } from '../../../data/models/order_pricing';
import type { TipConfig } from '../../../data/models/tip_config';
import { orderRemoteDataSourceProvider } from '../../../di/order_providers';
import { paymentGatewayProvider } from '../../../di/payment_providers';
import { PaymentOutcome } from '../../../platform/payment/payment_gateway';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { addressViewModelProvider } from '../../address/viewmodels/address_viewmodel';
import { cartViewModelProvider } from '../../cart/viewmodels/cart_viewmodel';
import { deliveryPointProvider, exploringHereProvider } from '../../home/viewmodels/user_location_provider';
import { currentZoneIdProvider } from '../../home/viewmodels/zone_viewmodel';
import { activeOrderViewModelProvider } from '../../orders/viewmodels/active_order_viewmodel';

export type Recipient = { name: string; phone: string };

/** What came of applying a code. An empty message means there is nothing to say. */
export type CouponResult = { ok: boolean; message: string };

/** The codes that were on the bill gave way to the one being tried. */
const replacedOthers = (others: string[], now: string[]) => others.some((c) => !now.includes(c));

export class CheckoutState {
  readonly calculation: OrderCalculation | null;
  readonly isCalculating: boolean;
  readonly error: string | null;

  /// Codes the customer attached, two at most. One can be attached without
  /// being on the bill: [OrderPricing.appliedOffer] says whether it landed.
  readonly couponCodes: string[];
  readonly deliveryMode: string;
  readonly addressId: string | null;
  readonly priceChangesAccepted: boolean;

  /// Chosen at checkout; 0 means no tip. Never preselected.
  readonly tipAmount: number;

  constructor(
    p: {
      calculation?: OrderCalculation | null;
      isCalculating?: boolean;
      error?: string | null;
      couponCodes?: string[];
      deliveryMode?: string;
      addressId?: string | null;
      priceChangesAccepted?: boolean;
      tipAmount?: number;
    } = {},
  ) {
    this.calculation = p.calculation ?? null;
    this.isCalculating = p.isCalculating ?? false;
    this.error = p.error ?? null;
    this.couponCodes = p.couponCodes ?? [];
    this.deliveryMode = p.deliveryMode ?? 'basic';
    this.addressId = p.addressId ?? null;
    this.priceChangesAccepted = p.priceChangesAccepted ?? false;
    this.tipAmount = p.tipAmount ?? 0;
  }

  get pricing(): OrderPricing | null {
    return this.calculation?.pricing ?? null;
  }

  /// Blocks order submission until the user acknowledges menu price drift.
  get needsPriceConfirmation(): boolean {
    return (this.calculation?.hasPriceChanges ?? false) && !this.priceChangesAccepted;
  }

  /// Why an attached code isn't applying, in the server's own words.
  ///
  /// The code stays attached when it stops qualifying — removing a dish should
  /// show "Add ₹149 more to use this coupon" under the code, not silently drop
  /// it, so it re-applies on the next preview once the cart qualifies again.
  /// The other offer is judged on its own and stays on the bill.
  couponErrorFor(code: string): string | null {
    if (!this.couponCodes.includes(code)) return null;
    return this.pricing?.couponErrors.find((e) => e.couponCode === code)?.message ?? null;
  }

  copyWith(
    p: {
      calculation?: OrderCalculation | null;
      isCalculating?: boolean;
      error?: string | null;
      couponCodes?: string[];
      deliveryMode?: string;
      addressId?: string | null;
      priceChangesAccepted?: boolean;
      tipAmount?: number;
      clearError?: boolean;
      clearCalculation?: boolean;
    } = {},
  ): CheckoutState {
    return new CheckoutState({
      calculation: p.clearCalculation ? null : (p.calculation ?? this.calculation),
      isCalculating: p.isCalculating ?? this.isCalculating,
      error: p.clearError ? null : (p.error ?? this.error),
      couponCodes: p.couponCodes ?? this.couponCodes,
      deliveryMode: p.deliveryMode ?? this.deliveryMode,
      addressId: p.addressId ?? this.addressId,
      priceChangesAccepted: p.priceChangesAccepted ?? this.priceChangesAccepted,
      tipAmount: p.tipAmount ?? this.tipAmount,
    });
  }
}

/** The request went out but no answer came back, so its result is unknown. */
export function replyLost(f: unknown): boolean {
  return f instanceof TimeoutFailure || f instanceof NetworkFailure || (f instanceof ServerFailure && (f.statusCode ?? 0) >= 502);
}

/** Whether [o] is the order this cart was just sent as. A minute of slack for the phone's clock. */
export function isSameOrder(
  o: Pick<OrderModel, 'createdAt' | 'isActive' | 'restaurantId' | 'paymentMethod' | 'items'>,
  items: { food: { id: string; restaurantId: string }; quantity: number }[],
  paymentMethod: string,
  sentAt: number,
): boolean {
  const key = (lines: [string, number][]) => lines.map(([id, q]) => `${id}x${q}`).sort().join(',');
  return (
    o.createdAt != null &&
    o.createdAt.getTime() > sentAt - 60000 &&
    o.isActive &&
    o.restaurantId === items[0]?.food.restaurantId &&
    o.paymentMethod === paymentMethod &&
    key(o.items.map((i) => [i.itemId, i.quantity])) === key(items.map((i) => [i.food.id, i.quantity]))
  );
}

/** Dart records compare by value: `previous != next` on ({lat, lng})?. */
function samePoint(a: { lat: number; lng: number } | null | undefined, b: { lat: number; lng: number } | null | undefined) {
  if (a == null || b == null) return a == b;
  return a.lat === b.lat && a.lng === b.lng;
}

/// Owns the bill.
///
/// Every figure shown at checkout comes from `POST /food/orders/calculate` —
/// nothing is summed client-side. Recalculates whenever the cart, coupon,
/// address or delivery mode changes.
export class CheckoutViewModel extends Notifier<CheckoutState> {
  private calcSeq = 0;
  private applying = false;
  private quotedRestaurantId: string | null = null;
  private soon: ReturnType<typeof setTimeout> | null = null;

  build(): CheckoutState {
    // Any cart mutation invalidates the server bill.
    // Any change to the lines, including switching to another restaurant's cart
    // with the same item count, which a count check missed (the bill kept the
    // other cart's total).
    this.ref.listen(cartViewModelProvider, (previous, next) => {
      if (previous?.items !== next.items) {
        this.recalculateSoon();
      }
    });

    // "Use my current location" on or off, or the phone moved while on: the
    // bill is measured from a different point now.
    this.ref.listen(deliveryPointProvider, (previous, next) => {
      if (!samePoint(previous, next) && this.ref.read(cartViewModelProvider).items.length > 0) {
        this.recalculateSoon();
      }
    });

    this.ref.onDispose(() => {
      if (this.soon != null) clearTimeout(this.soon);
    });

    // Schedule initial recalculation on build if cart is not empty.
    void Promise.resolve().then(() => {
      const cart = this.ref.read(cartViewModelProvider);
      if (cart.items.length > 0) {
        void this.recalculate();
      }
    });

    return new CheckoutState();
  }

  async setAddress(addressId: string | null): Promise<void> {
    // Not copyWith: that keeps the previous id when given null, and null here
    // means "back to the default address" (e.g. the chosen one was deleted).
    this.state = new CheckoutState({ ...this.state, addressId });
    await this.recalculate();
  }

  async setDeliveryMode(mode: string): Promise<void> {
    this.state = this.state.copyWith({ deliveryMode: mode });
    await this.recalculate();
  }

  /// Adds an offer beside the one already on the bill, two at most, and
  /// reports what the server actually granted. An offer that cannot be combined
  /// takes the other's place. A refused code is dropped, unless it only needs a
  /// bigger cart: that one stays attached and applies once the cart qualifies.
  async applyCoupon(raw: string): Promise<CouponResult> {
    const code = raw.trim().toUpperCase();
    if (code.length === 0 || this.applying) return { ok: false, message: '' };
    const applied = (this.state.pricing?.appliedCoupons ?? []).map((c) => c.code);
    if (applied.includes(code)) return { ok: false, message: `${code} is already applied` };
    if (applied.length >= MAX_OFFERS) {
      return { ok: false, message: 'Two offers are already applied. Remove one to use another.' };
    }

    const before = this.state.couponCodes;
    let others = before.filter((c) => c !== code);
    // A code still waiting for a bigger cart gives up its place first.
    if (others.length >= MAX_OFFERS) others = others.filter((c) => applied.includes(c));

    this.applying = true;
    try {
      await this.priceWith([...others, code]);
      let refusal = this.state.pricing?.couponErrors.find((e) => e.couponCode === code) ?? null;
      let replaced = false;
      if (refusal?.code === 'not-combinable') {
        const kept = refusal;
        await this.priceWith([code]);
        replaced = this.state.pricing?.appliedOffer(code) != null;
        if (!replaced) refusal = this.state.pricing?.couponErrors.find((e) => e.couponCode === code) ?? kept;
      }

      const offer = this.state.pricing?.appliedOffer(code) ?? null;
      if (offer != null) {
        const saved = offer.discount + offer.deliveryDiscount;
        return {
          ok: true,
          message: replaced
            ? `${code} applied. It cannot be combined with ${applied.join(', ')}.`
            : `Code ${code} applied — saved ${rupees(saved)}!`,
        };
      }
      const message = refusal?.message ?? this.state.error ?? `Code ${code} is not valid for this order`;
      if (refusal?.code !== 'min-order' || replacedOthers(others, this.state.couponCodes)) await this.priceWith(before);
      return { ok: false, message };
    } finally {
      this.applying = false;
    }
  }

  async removeCoupon(code: string): Promise<void> {
    this.state = this.state.copyWith({ couponCodes: this.state.couponCodes.filter((c) => c !== code) });
    await this.recalculate();
  }

  /// The bill with exactly these codes. Waits for a newer request, too: the
  /// cart changing meanwhile re-asks with the same codes.
  private async priceWith(couponCodes: string[]): Promise<void> {
    this.state = this.state.copyWith({ couponCodes });
    await this.recalculate();
    for (let i = 0; i < 100 && this.state.isCalculating; i++) await new Promise((r) => setTimeout(r, 100));
  }

  /// Sets (or clears, at 0) the tip for this order. Never summed
  /// client-side — `recalculate()` re-fetches the server total that now
  /// includes it.
  async setTip(amount: number): Promise<void> {
    this.state = this.state.copyWith({ tipAmount: amount < 0 ? 0 : amount });
    await this.recalculate();
  }

  /// One bill for changes that come together. Picking an address moves the
  /// delivery point and saves the cart too, and each asked for its own bill, so
  /// the total and the error flashed in turn.
  private recalculateSoon(): void {
    if (this.soon != null) clearTimeout(this.soon);
    // Marked at once: the bill on screen is already out of date.
    if (!this.state.isCalculating) this.state = this.state.copyWith({ isCalculating: true });
    this.soon = setTimeout(() => void this.recalculate(), 150);
  }

  /// Re-fetches the server bill for the current cart and options.
  async recalculate(): Promise<void> {
    if (this.soon != null) clearTimeout(this.soon);
    this.soon = null;
    const cart = this.ref.read(cartViewModelProvider);
    if (cart.items.length === 0) {
      this.state = this.state.copyWith({ isCalculating: false, clearError: true, clearCalculation: true });
      return;
    }

    // Fall back to the saved default address. `setAddress` is only called when
    // the customer picks one explicitly, so without this every preview was
    // priced with no address at all and the server had nothing to measure the
    // delivery fee against.
    // While exploring by the phone's location the saved default may be in
    // another city (a Bhiwandi default priced an Indore cart as 481 km away),
    // so the bill is measured from the phone instead.
    const exploring = this.state.addressId == null && this.ref.read(exploringHereProvider);
    const addressId =
      this.state.addressId ??
      (exploring ? null : (this.ref.read(addressViewModelProvider.notifier).defaultAddress?.id ?? null));

    const restaurantId = cart.items[0].food.restaurantId;
    if (restaurantId.length === 0) {
      this.state = this.state.copyWith({
        isCalculating: false,
        clearCalculation: true,
        error: 'This item is missing its restaurant. Please re-add it to the cart.',
      });
      return;
    }

    // Another restaurant's cart: its old bill must not show while this one loads.
    const otherCart = this.quotedRestaurantId !== restaurantId;
    this.quotedRestaurantId = restaurantId;
    // The last reason stays up until the new answer, so it does not blink.
    this.state = this.state.copyWith({ isCalculating: true, clearError: otherCart, clearCalculation: otherCart });
    const seq = ++this.calcSeq;

    try {
      const calculation: OrderCalculation = await this.ref.read(orderRemoteDataSourceProvider).calculate({
        items: cart.items,
        restaurantId,
        deliveryAddressId: addressId,
        deliveryPoint: exploring ? this.ref.read(deliveryPointProvider) : null,
        zoneId: this.ref.read(currentZoneIdProvider),
        couponCodes: this.state.couponCodes,
        deliveryMode: this.state.deliveryMode,
        tipAmount: this.state.tipAmount > 0 ? this.state.tipAmount : null,
      });
      // A newer request (the cart changed meanwhile) owns the bill.
      if (seq !== this.calcSeq) return;
      this.state = this.state.copyWith({
        calculation,
        isCalculating: false,
        clearError: true,
        priceChangesAccepted: false,
      });
    } catch (f) {
      if (seq !== this.calcSeq) return;
      if (f instanceof Failure) {
        // Drop the stale bill. Keeping it would show the previous cart's total
        // while the server prices something else.
        this.state = this.state.copyWith({ isCalculating: false, clearCalculation: true, error: f.message });
      } else {
        this.state = this.state.copyWith({
          isCalculating: false,
          clearCalculation: true,
          error: 'Could not calculate your bill.',
        });
      }
    }
  }

  /// After an order is placed: its tip and coupon belong to that order. They
  /// used to stay on and were silently added to the customer's next one.
  private finishOrder(): void {
    this.state = new CheckoutState({ addressId: this.state.addressId, deliveryMode: this.state.deliveryMode });
    this.ref.read(cartViewModelProvider.notifier).clearCart();
  }

  /// Accepts updated prices after the user confirms.
  async acceptPriceChanges(): Promise<void> {
    this.state = this.state.copyWith({ priceChangesAccepted: true });
  }

  /// Places the order. Returns `{ order, razorpay }` on success.
  ///
  /// Refuses to submit while price drift is unacknowledged.
  async placeOrder({
    address,
    customerName,
    customerPhone,
    restaurantName,
    paymentMethod = 'razorpay',
    note,
    deliveryInstructions,
    sendCutlery = false,
    recipient,
  }: {
    address: Record<string, any>;
    customerName: string;
    customerPhone: string;
    restaurantName: string;
    paymentMethod?: string;
    note?: string | null;
    deliveryInstructions?: string | null;
    sendCutlery?: boolean;
    recipient?: Recipient | null;
  }): Promise<{ result: Record<string, any> | null; error: string | null }> {
    const cart = this.ref.read(cartViewModelProvider);
    const pricing = this.state.pricing;

    if (cart.items.length === 0) return { result: null, error: 'Your cart is empty.' };
    if (this.state.isCalculating) return { result: null, error: 'Your bill is being updated. Please try again in a moment.' };
    if (pricing == null) {
      return { result: null, error: this.state.error ?? 'Bill not ready. Please try again.' };
    }
    if (this.state.needsPriceConfirmation) {
      return { result: null, error: 'Item prices changed. Please review before ordering.' };
    }

    const sentAt = Date.now();
    try {
      const result: Record<string, any> = await this.ref.read(orderRemoteDataSourceProvider).placeOrder({
        items: cart.items,
        restaurantId: cart.items[0].food.restaurantId,
        restaurantName,
        address,
        // The server's own pricing object, minus any coupon code it
        // refused on the last preview.
        pricing: pricing.orderPayload,
        customerName,
        customerPhone,
        paymentMethod,
        deliveryMode: this.state.deliveryMode,
        note: note ?? null,
        deliveryInstructions: deliveryInstructions ?? null,
        sendCutlery,
        zoneId: this.ref.read(currentZoneIdProvider),
        tipAmount: this.state.tipAmount > 0 ? this.state.tipAmount : null,
        recipient: recipient ?? null,
      });
      return { result, error: null };
    } catch (f) {
      if (replyLost(f)) {
        // No reply is not a refusal: the order may well have gone through.
        // Saying "try again" here made customers pay for a second one.
        const found = paymentMethod === 'razorpay' ? null : await this.findPlacedOrder(cart.items, paymentMethod, sentAt);
        if (found != null) return { result: { order: { _id: found.id } }, error: null };
        return {
          result: null,
          error: 'The connection dropped, so we could not confirm your order. Please check My Orders before trying again.',
        };
      }
      if (f instanceof Failure) {
        // The server re-prices on submit, so a refusal here usually means the
        // bill moved under the customer — a coupon's hours ended, or its last
        // redemption went. Re-preview so they see the real total before trying
        // again; never resubmit automatically at a price they haven't seen.
        await this.recalculate();
        return { result: null, error: f.message };
      }
      return { result: null, error: 'Could not place your order. Please try again.' };
    }
  }

  /// The order a lost reply was about, if the server did make it.
  private async findPlacedOrder(items: CartItemModel[], paymentMethod: string, sentAt: number): Promise<OrderModel | null> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 2500));
      try {
        const { orders } = await this.ref.read(orderRemoteDataSourceProvider).getOrderModels({ page: 1, limit: 5 });
        const match = orders.find((o) => isSameOrder(o, items, paymentMethod, sentAt));
        if (match != null) return match;
      } catch (_) {
        // Still offline: the customer is told to check My Orders.
      }
    }
    return null;
  }

  /// Places the order and drives payment to completion in one call.
  ///
  /// This is the whole checkout tail: `POST /orders` → Razorpay sheet →
  /// `verify-payment`. There is no intermediate in-app payment page; Razorpay's
  /// own sheet is the single payment surface, so it is opened directly from
  /// "Proceed to Payment".
  ///
  /// Clears the cart only once the payment has actually settled (success or
  /// webhook-pending), never on a cancellation or a hard failure.
  async payAndPlaceOrder({
    address,
    restaurantName,
    paymentMethod = 'razorpay',
    gatewayMethod,
    note,
    deliveryInstructions,
    sendCutlery = false,
    recipient,
  }: {
    address: Record<string, any>;
    restaurantName: string;
    paymentMethod?: string;
    gatewayMethod?: string | null;
    note?: string | null;
    deliveryInstructions?: string | null;
    sendCutlery?: boolean;
    recipient?: Recipient | null;
  }): Promise<PaymentFlowResult> {
    const user = this.ref.read(authViewModelProvider).value;
    // Ordering for someone else: the order still belongs to this account, but
    // the restaurant and rider see — and call — the person receiving it.
    const customerName: string = recipient?.name ?? user?.displayName ?? 'Customer';
    const customerPhone: string = recipient?.phone ?? user?.phone ?? '';

    const placed = await this.placeOrder({
      address,
      customerName,
      customerPhone,
      restaurantName,
      paymentMethod,
      note,
      deliveryInstructions,
      sendCutlery,
      recipient,
    });

    if (placed.error != null) {
      return new PaymentFlowResult({ outcome: PaymentOutcome.failed, message: placed.error });
    }

    const order = (placed.result?.['order'] ?? null) as Record<string, any> | null;
    const orderId = String(order?.['_id'] ?? order?.['orderMongoId'] ?? '');

    // For non-gateway payment methods (Cash on Delivery & Minto Wallet)
    if (paymentMethod === 'cash' || paymentMethod === 'wallet') {
      orderPlacedSound.placed(orderId);
      this.finishOrder();
      void this.ref.read(activeOrderViewModelProvider.notifier).fetchActiveOrder({ isRefresh: true });
      return new PaymentFlowResult({
        outcome: PaymentOutcome.success,
        message:
          paymentMethod === 'cash'
            ? 'Order placed with Cash on Delivery 🎉'
            : 'Order paid successfully using Quick Spicy Wallet 🎉',
        orderId,
      });
    }

    const razorpay = (placed.result?.['razorpay'] ?? null) as Record<string, any> | null;
    // Set when the admin picked Cashfree; then razorpay is null.
    const cashfree = (placed.result?.['cashfree'] ?? null) as Record<string, any> | null;

    const payment = await this.ref.read(paymentGatewayProvider).payForOrder({
      orderId,
      razorpay,
      cashfree,
      customerName,
      customerPhone,
      customerEmail: user?.email ?? null,
      method: gatewayMethod ?? null,
    });

    const settled = payment.isSuccess || payment.outcome === PaymentOutcome.pending;
    if (settled) {
      if (payment.isSuccess) orderPlacedSound.placed(orderId);
      else orderPlacedSound.awaitPayment(orderId);
      this.finishOrder();
      void this.ref.read(activeOrderViewModelProvider.notifier).fetchActiveOrder({ isRefresh: true });
    } else if (payment.outcome === PaymentOutcome.cancelled && orderId.length > 0) {
      // Don't leave a ghost `pending_payment` order behind when the user backs
      // out of the sheet.
      void Promise.resolve(this.ref.read(orderRemoteDataSourceProvider).discardPendingPayment(orderId)).catch(
        () => {},
      );
    }

    return new PaymentFlowResult({
      outcome: payment.outcome,
      message: payment.message,
      orderId,
    });
  }
}

export const checkoutViewModelProvider = NotifierProvider<CheckoutViewModel, CheckoutState>(
  () => new CheckoutViewModel(),
);

/// Outcome of the combined place-order + pay sequence.
export class PaymentFlowResult {
  readonly outcome: PaymentOutcome;
  readonly message: string;
  readonly orderId: string | null;

  constructor(p: { outcome: PaymentOutcome; message: string; orderId?: string | null }) {
    this.outcome = p.outcome;
    this.message = p.message;
    this.orderId = p.orderId ?? null;
  }

  /// True when the order exists and payment either succeeded or is awaiting the
  /// webhook — both cases should land the user on order tracking.
  get isPlaced(): boolean {
    return this.outcome === PaymentOutcome.success || this.outcome === PaymentOutcome.pending;
  }

  get isCancelled(): boolean {
    return this.outcome === PaymentOutcome.cancelled;
  }
}

/// Live tip presets from `GET /food/tips/config`. No fallback list: a failed
/// call or `tipsEnabled: false` both mean hide the tip section, never guess
/// retired amounts.
// autoDispose: fetched each time checkout opens. A plain FutureProvider kept
// the first answer for the whole app session, so turning tips on in the
// admin panel did nothing until the customer restarted the app.
export const tipConfigProvider = FutureProvider.autoDispose<TipConfig>((ref) => {
  return ref.watch(orderRemoteDataSourceProvider).getTipConfig();
});

/// COD cut-off from the admin's fee settings (null: no limit).
export const codMaxOrderValueProvider = FutureProvider<number | null>((ref) => {
  return ref.watch(orderRemoteDataSourceProvider).getCodMaxOrderValue();
});

/// The admin's delivery distance bands, for the delivery fee explainer.
export const deliveryFeeBandsProvider = FutureProvider<DeliveryFeeBand[]>((ref) => {
  return ref.watch(orderRemoteDataSourceProvider).getDeliveryFeeBands();
});
