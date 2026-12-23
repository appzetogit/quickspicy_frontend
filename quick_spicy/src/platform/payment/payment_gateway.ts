import { Platform } from 'react-native';
import { AppConstants } from '../../core/constants/app_constants';
import { Failure } from '../../core/error/failures';
import type { AccountRemoteDataSource } from '../../data/datasources/account_remote_datasource';
import type { OrderRemoteDataSource } from '../../data/datasources/order_remote_datasource';
import { openCashfreeCheckout } from './cashfree_checkout';

import { AppColors } from '../../presentation/branding/app_colors';
/** react-native-razorpay ships no typings; this is the slice we use. */
interface RazorpayCheckoutModule {
  open(options: Record<string, any>): Promise<RazorpaySuccess>;
  onExternalWalletSelection(cb: (data: Record<string, any>) => void): void;
}
interface RazorpaySuccess {
  razorpay_payment_id?: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const RazorpayCheckout: RazorpayCheckoutModule = require('react-native-razorpay').default;

/** Outcome of a gateway attempt. */
export enum PaymentOutcome {
  success = 'success',
  failed = 'failed',
  cancelled = 'cancelled',
  pending = 'pending',
}

export class PaymentResult {
  readonly outcome: PaymentOutcome;
  readonly message: string;

  /** The order as the server sees it after verification. */
  readonly order: Record<string, any> | null;

  constructor(outcome: PaymentOutcome, message: string, { order }: { order?: Record<string, any> | null } = {}) {
    this.outcome = outcome;
    this.message = message;
    this.order = order ?? null;
  }

  get isSuccess(): boolean {
    return this.outcome === PaymentOutcome.success;
  }
}

/** Simple Dart `Completer`. */
class Completer<T> {
  isCompleted = false;
  private _resolve!: (v: T) => void;
  readonly future: Promise<T> = new Promise<T>((r) => (this._resolve = r));
  complete(v: T) {
    if (this.isCompleted) return;
    this.isCompleted = true;
    this._resolve(v);
  }
}

/**
 * The Razorpay error a user-dismissed sheet arrives as. The native SDKs use
 * different codes (Android `Checkout.PAYMENT_CANCELED` = 0, iOS = 2), so the
 * description is checked too.
 */
function isCancelled(code: unknown, description: string): boolean {
  const c = typeof code === 'number' ? code : Number(code);
  if (Platform.OS === 'android' && c === 0) return true;
  if (Platform.OS === 'ios' && c === 2) return true;
  return /cancel/i.test(description);
}

/** The human message out of a Razorpay error (Android sends a JSON string). */
function errorMessage(description: unknown): string | null {
  if (description == null) return null;
  const text = `${description}`;
  try {
    const parsed = JSON.parse(text);
    const msg = parsed?.error?.description ?? parsed?.description;
    if (typeof msg === 'string' && msg.length > 0) return msg;
  } catch (_) {}
  return text.length > 0 ? text : null;
}

/**
 * Razorpay checkout wrapper.
 *
 * The flow the backend expects:
 *   1. `POST /food/orders` → `{ order, razorpay }`
 *   2. open Razorpay with `razorpay.orderId` / `key` / `amount` (paise)
 *   3. `POST /food/orders/verify-payment` with the signature triple
 *
 * The Razorpay webhook is the real source of truth — if client verification
 * fails but the webhook lands, the order still succeeds. So a verify failure
 * re-reads the order and reports `pending` rather than a hard failure.
 */
export class PaymentGateway {
  constructor(
    private readonly _orders: OrderRemoteDataSource,
    private readonly _account: AccountRemoteDataSource,
  ) {}

  /** Completes when the gateway sheet closes and verification settles. */
  private _pending: Completer<PaymentResult> | null = null;

  /** Bumped per sheet, so a late callback from a cleared sheet is ignored. */
  private _attempt = 0;

  /** Context for the in-flight attempt, so we can settle after verification. */
  private _orderId: string | null = null;
  private _topUpAmount: number | null = null;

  /**
   * Logo shown on the checkout sheet. Razorpay fetches it over the network, so
   * this must be a hosted URL — a bundled asset will not render.
   */
  private _brandLogoUrl: string = AppConstants.brandLogoUrl;

  /** Lets the app supply the backend's configured business logo at runtime. */
  set brandLogoUrl(url: string) {
    if (url.length > 0) this._brandLogoUrl = url;
  }

  private _attach(): number {
    this._attempt++;
    const attempt = this._attempt;
    RazorpayCheckout.onExternalWalletSelection((data) => {
      if (attempt === this._attempt) this._onExternalWallet(data);
    });
    return attempt;
  }

  dispose() {
    // RN: the native module removes its listeners itself once a sheet
    // settles; bumping the attempt detaches anything still in flight.
    this._attempt++;
  }

  /**
   * Opens Razorpay for an order that has already been created server-side.
   *
   * [razorpay] is the object returned alongside the order; when it's null the
   * gateway isn't configured and the caller should treat the order as pending.
   */
  async payForOrder({
    orderId,
    razorpay,
    cashfree,
    customerName,
    customerPhone,
    customerEmail,
    method,
  }: {
    orderId: string;
    razorpay: Record<string, any> | null;
    /** Set instead of razorpay when the admin picked Cashfree. */
    cashfree?: Record<string, any> | null;
    customerName: string;
    customerPhone: string;
    customerEmail?: string | null;
    method?: string | null;
  }): Promise<PaymentResult> {
    if (cashfree?.['paymentSessionId']) return this._payOrderWithCashfree(orderId, cashfree);
    const key = `${razorpay?.['key'] ?? AppConstants.razorpayKey}`;
    if (razorpay == null || razorpay['orderId'] == null || key.length === 0) {
      // TODO(backend): RAZORPAY_KEY_ID is unset on this deployment, so the API
      // returns `razorpay: null`. Until it's configured the order stays in
      // `pending_payment` and is swept by the expiry job.
      return new PaymentResult(
        PaymentOutcome.pending,
        'Online payment is not available right now. Your order was not charged.',
      );
    }

    this._orderId = orderId;
    this._topUpAmount = null;
    return this._open({
      razorpay,
      description: 'Order payment',
      method,
      customerName,
      customerPhone,
      customerEmail,
    });
  }

  /** Wallet top-up: creates the Razorpay order, opens the sheet, verifies. */
  async topUp({
    amount,
    customerName,
    customerPhone,
    customerEmail,
  }: {
    amount: number;
    customerName: string;
    customerPhone: string;
    customerEmail?: string | null;
  }): Promise<PaymentResult> {
    let razorpay: Record<string, any>;
    try {
      razorpay = await this._account.createTopupOrder(amount);
    } catch (f) {
      if (f instanceof Failure) return new PaymentResult(PaymentOutcome.failed, f.message);
      throw f;
    }

    if (razorpay['gateway'] === 'cashfree') return this._topUpWithCashfree(razorpay['cashfree'] ?? {}, amount);

    const key = `${razorpay['key'] ?? AppConstants.razorpayKey}`;
    if (razorpay['orderId'] == null || key.length === 0) {
      return new PaymentResult(PaymentOutcome.pending, 'Wallet top-up is unavailable right now.');
    }

    this._orderId = null;
    this._topUpAmount = amount;
    return this._open({
      razorpay,
      description: 'Wallet top-up',
      customerName,
      customerPhone,
      customerEmail,
    });
  }

  /**
   * Cashfree: its checkout runs in a WebView; whatever it reports, our server
   * asks Cashfree whether the money arrived. A payment still in progress (a
   * UPI app not yet approved) is pending: the webhook finishes it.
   */
  private async _payOrderWithCashfree(orderId: string, cashfree: Record<string, any>): Promise<PaymentResult> {
    const shown = await openCashfreeCheckout({
      paymentSessionId: `${cashfree['paymentSessionId']}`,
      environment: cashfree['environment'],
    });
    try {
      const verified = await this._orders.verifyPayment({ orderId, cashfreeOrderId: `${cashfree['orderId'] ?? ''}` });
      return new PaymentResult(PaymentOutcome.success, 'Payment successful.', { order: verified });
    } catch (e) {
      const why = e instanceof Failure ? e.message : '';
      // The server keeps the order if Cashfree says money is on its way, even after "cancelled".
      if (shown === 'cancelled') return new PaymentResult(PaymentOutcome.cancelled, 'Payment cancelled.');
      if (/verification failed/i.test(why)) return new PaymentResult(PaymentOutcome.failed, 'Payment failed.');
      return new PaymentResult(PaymentOutcome.pending, 'We are confirming your payment. This can take a moment.');
    }
  }

  private async _topUpWithCashfree(cashfree: Record<string, any>, amount: number): Promise<PaymentResult> {
    if (!cashfree['paymentSessionId']) {
      return new PaymentResult(PaymentOutcome.pending, 'Wallet top-up is unavailable right now.');
    }
    const shown = await openCashfreeCheckout({
      paymentSessionId: `${cashfree['paymentSessionId']}`,
      environment: cashfree['environment'],
    });
    try {
      await this._account.verifyTopup({ cashfreeOrderId: `${cashfree['orderId'] ?? ''}`, amount });
      return new PaymentResult(PaymentOutcome.success, 'Wallet topped up successfully.');
    } catch (e) {
      if (shown === 'cancelled') return new PaymentResult(PaymentOutcome.cancelled, 'Payment cancelled.');
      const why = e instanceof Failure && e.message.length > 0 ? `${e.message}. ` : '';
      return new PaymentResult(PaymentOutcome.pending, `${why}If money was deducted, it will reflect in your wallet shortly.`);
    }
  }

  private _open({
    razorpay,
    description,
    method,
    customerName,
    customerPhone,
    customerEmail,
  }: {
    razorpay: Record<string, any>;
    description: string;
    method?: string | null;
    customerName: string;
    customerPhone: string;
    customerEmail?: string | null;
  }): Promise<PaymentResult> {
    const attempt = this._attach();
    const pending = new Completer<PaymentResult>();
    this._pending = pending;

    const key = `${razorpay['key'] ?? AppConstants.razorpayKey}`;

    try {
      const prefill: Record<string, any> = { contact: customerPhone };
      if (customerEmail != null && customerEmail.length > 0) prefill['email'] = customerEmail;
      prefill['name'] = customerName;
      // Opens the sheet on the section picked at checkout.
      if (method != null) prefill['method'] = method;

      const options: Record<string, any> = {
        key,
        // Our consumer brand, not the legal entity registered on the Razorpay
        // account, which the sheet would otherwise show.
        name: AppConstants.brandName,
      };
      if (this._brandLogoUrl.length > 0) options['image'] = this._brandLogoUrl;
      options['theme'] = { color: AppColors.primary };
      options['order_id'] = razorpay['orderId'];
      // Already paise from the backend — never re-multiply.
      options['amount'] = razorpay['amount'];
      options['currency'] = razorpay['currency'] ?? 'INR';
      options['description'] = description;
      options['prefill'] = prefill;
      options['retry'] = { enabled: true, max_count: 3 };

      RazorpayCheckout.open(options).then(
        (data) => {
          if (attempt === this._attempt) void this._onSuccess(data ?? {});
        },
        (err: any) => {
          if (attempt === this._attempt) this._onError(err ?? {});
        },
      );
    } catch (e) {
      this._settle(new PaymentResult(PaymentOutcome.failed, 'Could not open the payment screen.'));
    }

    return pending.future;
  }

  private async _onSuccess(response: RazorpaySuccess): Promise<void> {
    const orderId = this._orderId;
    const topUp = this._topUpAmount;

    try {
      if (topUp != null) {
        await this._account.verifyTopup({
          razorpayOrderId: response.razorpay_order_id ?? '',
          razorpayPaymentId: response.razorpay_payment_id ?? '',
          razorpaySignature: response.razorpay_signature ?? '',
          amount: topUp,
        });
        this._settle(new PaymentResult(PaymentOutcome.success, 'Wallet topped up successfully.'));
        return;
      }

      if (orderId == null) {
        this._settle(new PaymentResult(PaymentOutcome.failed, 'Missing order reference.'));
        return;
      }

      const verified = await this._orders.verifyPayment({
        orderId,
        razorpayOrderId: response.razorpay_order_id ?? '',
        razorpayPaymentId: response.razorpay_payment_id ?? '',
        razorpaySignature: response.razorpay_signature ?? '',
      });
      this._settle(new PaymentResult(PaymentOutcome.success, 'Payment successful.', { order: verified }));
    } catch (e) {
      if (topUp != null) {
        // The server's own words ("Payment verification failed", …); the
        // wallet is reloaded by the caller in case the credit landed anyway.
        const why = e instanceof Failure && e.message.length > 0 ? `${e.message}. ` : '';
        this._settle(
          new PaymentResult(PaymentOutcome.pending, `${why}If money was deducted, it will reflect in your wallet shortly.`),
        );
        return;
      }
      // The webhook is authoritative — re-read the order instead of declaring
      // failure on a client-side verification hiccup.
      if (orderId != null) {
        try {
          const order = await this._orders.getOrder(orderId);
          const status = order?.['order']?.['payment']?.['status'];
          if (status === 'paid') {
            this._settle(new PaymentResult(PaymentOutcome.success, 'Payment successful.', { order }));
            return;
          }
        } catch (_) {
          // fall through to pending
        }
      }
      this._settle(
        new PaymentResult(PaymentOutcome.pending, 'We are confirming your payment. This can take a moment.'),
      );
    }
  }

  private _onError(response: { code?: unknown; description?: unknown }) {
    // Razorpay reports a user-dismissed sheet as an error with a cancel code.
    const message = errorMessage(response.description);
    const cancelled = isCancelled(response.code, message ?? '');
    this._settle(
      new PaymentResult(
        cancelled ? PaymentOutcome.cancelled : PaymentOutcome.failed,
        cancelled ? 'Payment cancelled.' : (message ?? 'Payment failed.'),
      ),
    );
  }

  private _onExternalWallet(_response: Record<string, any>) {
    this._settle(new PaymentResult(PaymentOutcome.pending, 'Completing payment in your wallet app.'));
  }

  private _settle(result: PaymentResult) {
    const pending = this._pending;
    this._pending = null;
    this._orderId = null;
    this._topUpAmount = null;
    this.dispose();
    if (pending != null && !pending.isCompleted) pending.complete(result);
  }

  /** Convenience used by the profile wallet sheet. */
  async topUpWallet({
    amount,
    onResult,
    customerName = '',
    customerPhone = '',
  }: {
    amount: number;
    onResult: (message: string) => void;
    customerName?: string;
    customerPhone?: string;
  }): Promise<void> {
    const result = await this.topUp({
      amount,
      customerName,
      customerPhone,
    });
    onResult(result.message);
  }
}
