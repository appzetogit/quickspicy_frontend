import { Notifier, NotifierProvider } from '../../../core/state/riverpod';

export class NotificationSettingsState {
  readonly orderStatus: boolean;
  readonly promoOffers: boolean;
  readonly soundAlerts: boolean;

  constructor(p: { orderStatus?: boolean; promoOffers?: boolean; soundAlerts?: boolean } = {}) {
    this.orderStatus = p.orderStatus ?? true;
    this.promoOffers = p.promoOffers ?? true;
    this.soundAlerts = p.soundAlerts ?? true;
  }

  copyWith(p: Partial<{ orderStatus: boolean; promoOffers: boolean; soundAlerts: boolean }>): NotificationSettingsState {
    return new NotificationSettingsState({
      orderStatus: p.orderStatus ?? this.orderStatus,
      promoOffers: p.promoOffers ?? this.promoOffers,
      soundAlerts: p.soundAlerts ?? this.soundAlerts,
    });
  }
}

export class NotificationsViewModel extends Notifier<NotificationSettingsState> {
  build(): NotificationSettingsState {
    return new NotificationSettingsState();
  }

  toggleOrderStatus(val: boolean) {
    this.state = this.state.copyWith({ orderStatus: val });
  }

  togglePromoOffers(val: boolean) {
    this.state = this.state.copyWith({ promoOffers: val });
  }

  toggleSoundAlerts(val: boolean) {
    this.state = this.state.copyWith({ soundAlerts: val });
  }
}

export const notificationsViewModelProvider = NotifierProvider<NotificationsViewModel, NotificationSettingsState>(
  () => new NotificationsViewModel(),
);
