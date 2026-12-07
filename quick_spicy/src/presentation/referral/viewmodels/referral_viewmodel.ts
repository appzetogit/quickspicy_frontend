import { FutureProvider, Provider } from '../../../core/state/riverpod';
import { AppConstants } from '../../../core/constants/app_constants';
import type { ReferralDetails } from '../../../data/models/wallet_model';
import { accountRemoteDataSourceProvider } from '../../../di/account_providers';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';

/** Referral stats and invite history from `GET /food/user/referrals/details`. */
export const referralDetailsProvider = FutureProvider.autoDispose<ReferralDetails>(async (ref) => {
  const account = ref.watch(accountRemoteDataSourceProvider);
  return account.getReferralDetails();
});

/**
 * The share link lands on the invite page, which copies the code for the
 * friend's signup step. Under /api because production nginx only forwards that.
 */
export const referralShareLinkProvider = Provider<string>((ref) => {
  const code: string = ref.watch(authViewModelProvider).value?.referralCode ?? '';
  if (code.length === 0) return '';
  return `${AppConstants.hostUrl}/api/v1/share/invite?ref=${code}`;
});
