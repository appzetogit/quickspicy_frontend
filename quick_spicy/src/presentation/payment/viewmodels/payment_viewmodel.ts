import { Notifier, NotifierProvider } from '../../../core/state/riverpod';

export class PaymentMethodModel {
  readonly id: string;
  readonly type: string; // 'Card', 'UPI', 'Wallet', 'NetBanking'
  readonly title: string;
  readonly subtitle: string;
  readonly isDefault: boolean;

  constructor(p: { id: string; type: string; title: string; subtitle: string; isDefault?: boolean }) {
    this.id = p.id;
    this.type = p.type;
    this.title = p.title;
    this.subtitle = p.subtitle;
    this.isDefault = p.isDefault ?? false;
  }

  copyWith(
    p: Partial<{ id: string; type: string; title: string; subtitle: string; isDefault: boolean }> = {},
  ): PaymentMethodModel {
    return new PaymentMethodModel({
      id: p.id ?? this.id,
      type: p.type ?? this.type,
      title: p.title ?? this.title,
      subtitle: p.subtitle ?? this.subtitle,
      isDefault: p.isDefault ?? this.isDefault,
    });
  }
}

export class PaymentViewModel extends Notifier<PaymentMethodModel[]> {
  build(): PaymentMethodModel[] {
    // Empty by design. This used to seed three fabricated instruments (a
    // real-looking UPI handle, an "HDFC card ending 4921"). This backend stores
    // no saved payment methods — Razorpay is invoked per order — so there is
    // nothing truthful to list until such an endpoint exists.
    return [];
  }

  addPaymentMethod(method: PaymentMethodModel) {
    if (method.isDefault) {
      this.state = this.state.map((m) => m.copyWith({ isDefault: false }));
    }
    this.state = [...this.state, method];
  }

  removePaymentMethod(id: string) {
    this.state = this.state.filter((m) => m.id !== id);
    if (this.state.length > 0 && !this.state.some((m) => m.isDefault)) {
      this.state = [this.state[0].copyWith({ isDefault: true }), ...this.state.slice(1)];
    }
  }

  setDefaultPaymentMethod(id: string) {
    this.state = this.state.map((m) => m.copyWith({ isDefault: m.id === id }));
  }
}

export const paymentViewModelProvider = NotifierProvider<PaymentViewModel, PaymentMethodModel[]>(
  () => new PaymentViewModel(),
);
