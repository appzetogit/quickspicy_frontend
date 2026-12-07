import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DeviceInfo from 'react-native-device-info';

/** Parses `a=b&c=d` into a map (Dart `Uri.parse('http://dummy.com?$s').queryParameters`). */
function queryParameters(query: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of query.split('&')) {
    if (!part) continue;
    const i = part.indexOf('=');
    const key = i < 0 ? part : part.slice(0, i);
    const value = i < 0 ? '' : part.slice(i + 1);
    try {
      out[decodeURIComponent(key.replace(/\+/g, ' '))] = decodeURIComponent(value.replace(/\+/g, ' '));
    } catch {
      out[key] = value;
    }
  }
  return out;
}

export class ReferralTrackingService {
  private static readonly _referralKey = 'referral_code';

  static async initialize(): Promise<void> {
    try {
      if ((await AsyncStorage.getItem(ReferralTrackingService._referralKey)) != null) {
        return; // Already have a code
      }

      let code: string | null = null;

      // Check Install Referrer (Android only)
      if (Platform.OS === 'android') {
        try {
          const referrerString = await DeviceInfo.getInstallReferrer();

          if (referrerString != null && referrerString.length > 0 && referrerString !== 'unknown') {
            // The referrer string is typically URL-encoded parameters like:
            // "utm_source=google-play&utm_medium=organic"
            // or "referrer=6a64baafc8248e1b5dc44e0f"
            const params = queryParameters(referrerString);
            code = params['ref'] ?? params['referrer'] ?? null;

            // If we couldn't parse it as query param, and it doesn't look like standard utm tags,
            // it might be the raw code itself.
            if (code == null && !referrerString.includes('utm_')) {
              code = referrerString;
            }
          }
        } catch (e) {
          console.log(`Failed to get install referrer: ${e}`);
        }
      }

      if (code != null && code.length > 0) {
        await AsyncStorage.setItem(ReferralTrackingService._referralKey, code);
      }
    } catch (e) {
      console.log(`Error initializing ReferralTrackingService: ${e}`);
    }
  }

  static getReferralCode(): Promise<string | null> {
    return AsyncStorage.getItem(ReferralTrackingService._referralKey);
  }

  static async saveReferralCode(code: string): Promise<void> {
    await AsyncStorage.setItem(ReferralTrackingService._referralKey, code);
  }

  static async clearReferralCode(): Promise<void> {
    await AsyncStorage.removeItem(ReferralTrackingService._referralKey);
  }
}
