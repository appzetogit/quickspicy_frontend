export class RouteNames {
  static readonly splash = '/';
  static readonly onboarding = '/onboarding';
  static readonly login = '/login';
  static readonly signup = '/signup';
  static readonly otp = '/otp';
  /** Collects the customer's name right after their first verification. */
  static readonly profileSetup = '/profile-setup';
  static readonly forgotPassword = '/forgot-password';
  static readonly home = '/home';
  static readonly search = '/search';
  static readonly cart = '/cart';
  static readonly buyAgain = '/buy-again';
  static readonly orders = '/orders';
  static readonly profile = '/profile';
  static readonly restaurantDetail = '/restaurant-detail';
  static readonly foodDetail = '/food-detail';
  static readonly addAddress = '/add-address';
  static readonly allOffers = '/all-offers';
  static readonly store99 = '/store-99';
  static readonly notifications = '/notifications';
  static readonly orderDetails = '/orders/details/:id';
  static readonly orderTracking = '/orders/track/:id';
  static readonly orderDelivered = '/orders/delivered/:id';
  static readonly orderCancelled = '/orders/cancelled/:id';
  static readonly referral = '/referral';
  static readonly referralTicket = '/refer-earn/ticket';
  static readonly favorites = '/favorites';
  static readonly wallet = '/wallet';
  static readonly chat = '/chat';
  static readonly homeFilter = '/home-filter';
  static readonly allCategories = '/all-categories';
  static readonly reorder = '/reorder';
  static readonly webView = '/webview';
  static readonly about = '/about';
  static readonly helpSupport = '/help-support';
  static readonly privacyPolicy = '/privacy-policy';
  static readonly termsConditions = '/terms-conditions';
  static readonly editProfile = '/edit-profile';
  static get checkout() {
    return '/checkout';
  }
}
