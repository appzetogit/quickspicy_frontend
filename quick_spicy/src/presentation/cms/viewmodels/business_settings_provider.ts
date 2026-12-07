import { FutureProvider } from '../../../core/state/riverpod';
import { ApiPaths } from '../../../core/config/api_config';
import { apiClientProvider } from '../../../di/network_providers';

/**
 * Company contact details from `GET /food/admin/business-settings/public`.
 *
 * Fields the backend leaves blank are simply not shown rather than filled
 * with a placeholder.
 */
export const businessSettingsProvider = FutureProvider<Record<string, any>>(async (ref) => {
  const data = await ref.watch(apiClientProvider).get<Record<string, any>>(ApiPaths.businessSettings, { auth: false });
  const settings = data['businessSettings'];
  return settings != null && typeof settings === 'object' && !Array.isArray(settings)
    ? (settings as Record<string, any>)
    : data;
});
