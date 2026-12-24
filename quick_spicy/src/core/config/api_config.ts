import { AppConstants } from '../constants/app_constants';

/**
 * Central API configuration.
 *
 * Base URL is overridable at build time so staging/prod never require a
 * code change: `EXPO_PUBLIC_API_BASE_URL=https://…`.
 */
export class ApiConfig {
  private constructor() {}

  static readonly host: string = AppConstants.hostUrl;

  static readonly baseUrl: string = AppConstants.baseUrl;

  /** Duration in ms (Dart: 20 seconds). */
  static readonly connectTimeout: number = 20000;
  /** Duration in ms (Dart: 30 seconds). */
  static readonly receiveTimeout: number = 30000;

  /**
   * Resolves a possibly-relative upload path (`/uploads/...`) to an absolute
   * URL. The API mixes absolute and relative image paths across endpoints.
   */
  static resolveMedia(path: string | null | undefined): string {
    if (path == null || path.length === 0) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    // Seeded records carry inline `data:image/svg+xml;utf8,...` placeholders.
    // Prefixing those with the host produced
    // `https://api.mintofood.com/data:image/...`, i.e. a guaranteed 404.
    if (path.startsWith('data:')) return path;
    return path.startsWith('/') ? `${ApiConfig.host}${path}` : `${ApiConfig.host}/${path}`;
  }
}

/** Endpoint paths, relative to [ApiConfig.baseUrl]. */
export class ApiPaths {
  private constructor() {}

  // ---- Auth ----
  static readonly requestOtp = '/food/auth/user/request-otp';
  static readonly verifyOtp = '/food/auth/user/verify-otp';
  static readonly refreshToken = '/food/auth/refresh-token';
  static readonly logout = '/food/auth/logout';
  static readonly me = '/food/auth/me';

  // ---- User ----
  static readonly profile = '/food/user/profile';
  static readonly profileImage = '/food/user/profile/profile-image';
  static readonly addresses = '/food/user/addresses';
  static readonly cart = '/food/user/cart';
  static readonly wallet = '/food/user/wallet';
  /** Coupons unlocked by earlier orders, and the one to announce. */
  static readonly orderRewards = '/food/user/order-rewards';
  static readonly cashbackHistory = '/food/user/cashback';
  static readonly refundHistory = '/food/user/refunds';
  static readonly cashbackSettings = '/food/admin/cashback-settings/public';
  static readonly referralStats = '/food/user/referrals/stats';
  static readonly referralDetails = '/food/user/referrals/details';
  static readonly referralApply = '/food/user/referrals/apply';
  static readonly favorites = '/food/user/favorites';
  static readonly favoriteRestaurants = '/food/user/favorites/restaurants';
  static readonly favoriteFoods = '/food/user/favorites/foods';

  // ---- Chat ----
  static readonly chatConversations = '/food/chat/conversations';
  static readonly chatMessages = '/food/chat/messages';
  static chatConversationRead(conversationId: string): string {
    return `/food/chat/conversations/${conversationId}/read`;
  }

  // ---- Discovery ----
  static readonly restaurants = '/food/restaurant/restaurants';
  static readonly publicFoods = '/food/restaurant/public/foods';
  static readonly categories = '/food/restaurant/categories/public';
  static readonly offers = '/food/restaurant/offers';
  static readonly searchUnified = '/food/search/unified';
  /** Past dishes grouped by store, at today's prices. */
  static readonly reorder = '/food/user/reorder';
  /** Admin's "pause orders" switch for the customer's zone (or all zones). */
  static readonly serviceStatus = '/food/public/service-status';
  /** Type-ahead: "<q> — See all restaurants" plus the dish varieties on sale. */
  static readonly searchSuggest = '/food/search/suggest';
  /** Restaurants serving an available dish matching q, in reach. */
  static readonly searchDishRestaurants = '/food/search/restaurants';
  /** Dishes in reach, filterable by categoryId (no q needed then). */
  static readonly searchDishes = '/food/search/dishes';

  static restaurantById(id: string): string {
    return `${ApiPaths.restaurants}/${id}`;
  }
  static restaurantMenu(id: string): string {
    return `${ApiPaths.restaurants}/${id}/menu`;
  }
  static restaurantAddons(id: string): string {
    return `${ApiPaths.restaurants}/${id}/addons`;
  }
  static restaurantReviews(id: string): string {
    return `${ApiPaths.restaurants}/${id}/reviews`;
  }
  static restaurantTimings(id: string): string {
    return `${ApiPaths.restaurants}/${id}/outlet-timings`;
  }

  // ---- Home / landing ----
  static readonly heroBanners = '/food/hero-banners/public';

  /**
   * Admin-managed promotional banners for the home carousel.
   *
   * The backend already filters to active banners inside their start/end
   * window and sorts by sortOrder, so the app renders whatever it is given in
   * the order it arrives — scheduling is an admin concern, not a client one.
   */
  static readonly promoBanners = '/food/hero-banners/home-promotion/public';

  /**
   * Admin-managed "deal" cards (Items under ₹X etc.) for the home screen's
   * deals row. Backed by the existing Under-250 banner CMS — no new backend
   * endpoint needed, the home screen just wasn't wired to it before.
   */
  static readonly dealBanners = '/food/hero-banners/under-250/public';

  /**
   * Admin-managed offer banners — "Promotions Management → Offer Banners" —
   * a separate CMS from the hero/deal banners above. Each banner carries its
   * own `ctaLink`, unlike the hero carousel which always opens All Offers.
   */
  static readonly offerBanners = '/food/offer-banners/public';
  static readonly topBanners = '/food/top-banners/public';
  static readonly exploreIcons = '/food/explore-icons/public';
  static readonly landingSettings = '/food/landing/settings/public';

  // ---- Zones ----
  static readonly zoneDetect = '/food/zones/detect';

  // ---- Orders ----
  static readonly orders = '/food/orders';
  static readonly orderCalculate = '/food/orders/calculate';
  static readonly verifyPayment = '/food/orders/verify-payment';
  static orderById(id: string): string {
    return `${ApiPaths.orders}/${id}`;
  }

  // ---- Tips ----
  static readonly tipConfig = '/food/tips/config';
  static orderTip(id: string): string {
    return `${ApiPaths.orders}/${id}/tip`;
  }

  /**
   * The customer's printable bill for a placed order: self-contained HTML
   * (inline styles, no network assets). Behind the user token.
   */
  static orderInvoicePdf(id: string): string {
    return `${ApiPaths.orders}/${id}/invoice.pdf`;
  }

  static orderInvoiceHtml(id: string): string {
    return `${ApiPaths.orders}/${id}/invoice.html`;
  }

  // ---- Notifications / FCM ----
  static readonly notificationInbox = '/food/notifications/inbox';
  static readonly fcmSaveMobile = '/fcm-tokens/mobile/save';
  static readonly fcmRemove = '/fcm-tokens/remove';
  static readonly fcmTest = '/fcm-tokens/test';

  // ---- CMS / settings ----
  static readonly businessSettings = '/food/admin/business-settings/public';
  static readonly appTheme = '/food/admin/power-scanning/public';
  static readonly featureSettings = '/food/admin/feature-settings/public';
  static readonly feeSettings = '/food/admin/fee-settings/public';
  static cmsPage(key: string): string {
    return `/food/pages/${key}`;
  }
}
