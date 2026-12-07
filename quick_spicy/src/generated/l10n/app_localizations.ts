/**
 * Port of the gen-l10n output (`app_localizations.dart` +
 * `app_localizations_en.dart`, from `lib/l10n/app_en.arb`).
 *
 * Callers look up localized strings with `AppLocalizations.of()!.home`
 * (BuildContext dropped). Only English is supported.
 */
export abstract class AppLocalizations {
  readonly localeName: string;

  constructor(locale: string) {
    this.localeName = locale;
  }

  private static _en: AppLocalizations | null = null;

  /** Dart `AppLocalizations.of(context)` — always the English instance. */
  static of(): AppLocalizations | null {
    return (AppLocalizations._en ??= new AppLocalizationsEn());
  }

  /** A list of this localizations delegate's supported locales. */
  static readonly supportedLocales: string[] = ['en'];

  /** No description provided for @appName. — In en: 'MintoFood' */
  abstract get appName(): string;
  /** In en: 'Hello {user}' */
  abstract exitMessage(user: unknown): string;
  abstract get home(): string;
  abstract get search(): string;
  abstract get cart(): string;
  abstract get orders(): string;
  abstract get profile(): string;
  abstract get add(): string;
  abstract get addToCart(): string;
  abstract get addItems(): string;
  abstract get viewCart(): string;
  abstract get checkout(): string;
  abstract get placeOrder(): string;
  abstract get proceedToPayment(): string;
  abstract get totalPaid(): string;
  abstract get billDetails(): string;
  abstract get itemTotal(): string;
  abstract get deliveryFee(): string;
  abstract get platformFee(): string;
  abstract get taxesAndCharges(): string;
  abstract get discount(): string;
  abstract get couponDiscount(): string;
  abstract get walletDiscount(): string;
  abstract get packingCharges(): string;
  abstract get tip(): string;
  abstract get ratings(): string;
  abstract get prepTime(): string;
  abstract get calories(): string;
  abstract get orderPlaced(): string;
  abstract get orderConfirmed(): string;
  abstract get trackOrder(): string;
  abstract get continueShopping(): string;
  abstract get reorderItems(): string;
  abstract get deliveryAddress(): string;
  abstract get cookingRequests(): string;
  abstract get replaceCart(): string;
}

/** The translations for English (`en`). */
export class AppLocalizationsEn extends AppLocalizations {
  constructor(locale: string = 'en') {
    super(locale);
  }

  get appName() {
    return 'MintoFood';
  }
  exitMessage(user: unknown): string {
    return `Hello ${user}`;
  }
  get home() {
    return 'Home';
  }
  get search() {
    return 'Search';
  }
  get cart() {
    return 'Cart';
  }
  get orders() {
    return 'Orders';
  }
  get profile() {
    return 'Profile';
  }
  get add() {
    return 'ADD';
  }
  get addToCart() {
    return 'Add to Cart';
  }
  get addItems() {
    return 'Add Items';
  }
  get viewCart() {
    return 'View Cart';
  }
  get checkout() {
    return 'Checkout';
  }
  get placeOrder() {
    return 'Place Order';
  }
  get proceedToPayment() {
    return 'Proceed to Payment';
  }
  get totalPaid() {
    return 'Total Paid';
  }
  get billDetails() {
    return 'Bill Details';
  }
  get itemTotal() {
    return 'Item Total';
  }
  get deliveryFee() {
    return 'Delivery Fee';
  }
  get platformFee() {
    return 'Platform Fee';
  }
  get taxesAndCharges() {
    return 'GST / Taxes';
  }
  get discount() {
    return 'Discount';
  }
  get couponDiscount() {
    return 'Coupon Discount';
  }
  get walletDiscount() {
    return 'Wallet Discount';
  }
  get packingCharges() {
    return 'Packing Charges';
  }
  get tip() {
    return 'Tip';
  }
  get ratings() {
    return 'Ratings';
  }
  get prepTime() {
    return 'Prep Time';
  }
  get calories() {
    return 'Calories';
  }
  get orderPlaced() {
    return 'Order placed!';
  }
  get orderConfirmed() {
    return 'Order confirmed!';
  }
  get trackOrder() {
    return 'Track Order';
  }
  get continueShopping() {
    return 'Continue Shopping';
  }
  get reorderItems() {
    return 'Reorder these items';
  }
  get deliveryAddress() {
    return 'Delivering to';
  }
  get cookingRequests() {
    return 'Cooking requests';
  }
  get replaceCart() {
    return 'Replace Cart?';
  }
}

/** Dart `lookupAppLocalizations(locale)`. */
export function lookupAppLocalizations(locale: string): AppLocalizations {
  const lang = locale.split(/[-_]/)[0];
  switch (lang) {
    case 'en':
      return new AppLocalizationsEn();
  }
  throw new Error(
    `AppLocalizations.delegate failed to load unsupported locale "${locale}". This is likely an issue with the localizations generation tool.`,
  );
}
