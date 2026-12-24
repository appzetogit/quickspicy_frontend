/** Port of core/network/api_endpoints.dart.
 *
 * Central catalog of backend API paths (relative to [AppConstants.baseUrl]). */
export class ApiEndpoints {
  private constructor() {}

  // Auth
  static readonly requestOtp = '/food/auth/delivery/request-otp';
  static readonly verifyOtp = '/food/auth/delivery/verify-otp';
  static readonly refreshToken = '/food/auth/refresh-token';
  static readonly logout = '/food/auth/logout';
  static readonly me = '/food/auth/me';

  // Registration & profile
  static readonly register = '/food/delivery/register';
  static checkVehicle(number: string): string {
    return `/food/delivery/check-vehicle/${number}`;
  }
  static readonly profile = '/food/delivery/profile';
  static readonly profileDetails = '/food/delivery/profile/details';
  static readonly profilePhotoBase64 = '/food/delivery/profile/photo-base64';
  static readonly profileBankDetails = '/food/delivery/profile/bank-details';
  static readonly deleteAccount = '/food/delivery/account';
  static readonly reverify = '/food/delivery/reverify';

  // Availability
  static readonly availability = '/food/delivery/availability';
  // GET: is today's photo needed. POST (multipart `photo`): send it.
  static readonly dutyPhoto = '/food/delivery/duty-photo';
  // The rider's own zones and cohort, with boundaries, for the Home map.
  static readonly serviceArea = '/food/delivery/service-area';

  // Orders
  static readonly ordersAvailable = '/food/delivery/orders/available';
  static readonly ordersCurrent = '/food/delivery/orders/current';
  // Every accepted, unfinished trip of this rider, oldest accepted first.
  static readonly ordersActive = '/food/delivery/orders/active';
  static orderDetails(orderId: string): string {
    return `/food/delivery/orders/${orderId}`;
  }
  static orderAccept(orderId: string): string {
    return `/food/delivery/orders/${orderId}/accept`;
  }
  static orderReject(orderId: string): string {
    return `/food/delivery/orders/${orderId}/reject`;
  }
  static orderReachedPickup(orderId: string): string {
    return `/food/delivery/orders/${orderId}/reached-pickup`;
  }
  static orderConfirmPickup(orderId: string): string {
    return `/food/delivery/orders/${orderId}/confirm-pickup`;
  }
  static orderReachedDrop(orderId: string): string {
    return `/food/delivery/orders/${orderId}/reached-drop`;
  }
  static orderVerifyDropOtp(orderId: string): string {
    return `/food/delivery/orders/${orderId}/verify-drop-otp`;
  }
  static orderComplete(orderId: string): string {
    return `/food/delivery/orders/${orderId}/complete`;
  }
  static orderStatus(orderId: string): string {
    return `/food/delivery/orders/${orderId}/status`;
  }
  static orderRoute(orderId: string): string {
    return `/food/delivery/orders/${orderId}/route`;
  }
  static orderRateCustomer(orderId: string): string {
    return `/food/delivery/orders/${orderId}/rate-customer`;
  }

  // Payment collection
  static collectQr(orderId: string): string {
    return `/food/delivery/orders/${orderId}/collect/qr`;
  }
  static paymentStatus(orderId: string): string {
    return `/food/delivery/orders/${orderId}/payment-status`;
  }
  static collectCash(orderId: string): string {
    return `/food/delivery/orders/${orderId}/collect/cash`;
  }
  static collectUpiConfirm(orderId: string): string {
    return `/food/delivery/orders/${orderId}/collect/upi-confirm`;
  }
  static changeOwed(orderId: string): string {
    return `/food/delivery/orders/${orderId}/change-owed`;
  }
  static runningLate(orderId: string): string {
    return `/food/delivery/orders/${orderId}/running-late`;
  }

  // Wallet
  static readonly wallet = '/food/delivery/wallet';
  static readonly walletWithdraw = '/food/delivery/wallet/withdraw';
  static readonly walletDepositOrder = '/food/delivery/wallet/deposit/order';
  static readonly walletDepositVerify = '/food/delivery/wallet/deposit/verify';

  // Earnings / trips / settings
  static readonly earnings = '/food/delivery/earnings';
  static readonly tripHistory = '/food/delivery/trip-history';
  static readonly pocketDetails = '/food/delivery/pocket-details';
  static readonly earningAddonsActive = '/food/delivery/earning-addons/active';
  static readonly cashLimit = '/food/delivery/cash-limit';

  static readonly emergencyHelp = '/food/delivery/emergency-help';
  static readonly referralStats = '/food/delivery/referrals/stats';

  // Support tickets
  static readonly supportTickets = '/food/delivery/support-tickets';
  static supportTicketDetails(id: string): string {
    return `/food/delivery/support-tickets/${id}`;
  }

  // Emergency order reassignment
  static readonly emergencyRequests = '/food/delivery/order-emergency-requests';
  static emergencyRequestDetails(id: string): string {
    return `/food/delivery/order-emergency-requests/${id}`;
  }

  // Chat
  static readonly chatMessages = '/food/chat/messages';
  static readonly chatConversations = '/food/chat/conversations';
  static chatConversationRead(conversationId: string): string {
    return `/food/chat/conversations/${conversationId}/read`;
  }

  // Push notifications
  static readonly fcmTokenSaveMobile = '/fcm-tokens/mobile/save';
  static readonly fcmTokenRemove = '/fcm-tokens/remove';
  static readonly notificationsInbox = '/food/notifications/inbox';
  static notificationRead(id: string): string {
    return `/food/notifications/${id}/read`;
  }
  static notificationDelete(id: string): string {
    return `/food/notifications/${id}`;
  }
  static readonly notificationsDeleteAll = '/food/notifications/inbox/all';
}
