import { Provider } from '../core/state/riverpod';
import { PaymentGateway } from '../platform/payment/payment_gateway';
import { accountRemoteDataSourceProvider } from './account_providers';
import { orderRemoteDataSourceProvider } from './order_providers';

/**
 * Razorpay checkout wrapper. Disposed with the container so native listeners
 * are always cleared.
 */
export const paymentGatewayProvider = Provider<PaymentGateway>((ref) => {
  const gateway = new PaymentGateway(
    ref.watch(orderRemoteDataSourceProvider),
    ref.watch(accountRemoteDataSourceProvider),
  );
  ref.onDispose(() => gateway.dispose());
  return gateway;
});
