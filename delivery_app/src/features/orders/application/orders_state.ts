import type { DeliveryOrder } from '../data/models/delivery_order';

export abstract class OrdersState {}

export class OrdersInitial extends OrdersState {}

export class OrdersLoading extends OrdersState {}

export class OrdersLoaded extends OrdersState {
  readonly availableOrders: DeliveryOrder[];

  /** The trip shown on the trip screen. Always one of activeOrders when set. */
  readonly currentOrder: DeliveryOrder | null;

  /**
   * Every accepted, unfinished trip of this rider, oldest accepted first.
   * More than one only when the admin lets a rider carry several orders.
   */
  readonly activeOrders: DeliveryOrder[];

  constructor(p: {
    availableOrders: DeliveryOrder[];
    currentOrder: DeliveryOrder | null;
    activeOrders?: DeliveryOrder[];
  }) {
    super();
    this.availableOrders = p.availableOrders;
    this.currentOrder = p.currentOrder;
    this.activeOrders = p.activeOrders ?? [];
  }

  get hasActiveOrder(): boolean {
    return this.currentOrder != null;
  }

  copyWith(p: {
    availableOrders?: DeliveryOrder[];
    currentOrder?: () => DeliveryOrder | null;
    activeOrders?: DeliveryOrder[];
  }): OrdersLoaded {
    return new OrdersLoaded({
      availableOrders: p.availableOrders ?? this.availableOrders,
      currentOrder: p.currentOrder != null ? p.currentOrder() : this.currentOrder,
      activeOrders: p.activeOrders ?? this.activeOrders,
    });
  }
}

export class OrdersError extends OrdersState {
  constructor(readonly message: string) {
    super();
  }
}
