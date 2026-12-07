import { Linking } from 'react-native';

/**
 * [raw] as +91XXXXXXXXXX when it is an Indian mobile in any of the shapes
 * numbers arrive in ("9876543210", "09876543210", "919876543210",
 * "+91 98765 43210"); otherwise just its digits (short numbers like 100).
 */
export function indianPhone(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.substring(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.substring(1);
  if (digits.length === 10) return `+91${digits}`;
  return raw.replace(/[^\d+]/g, '');
}

/**
 * Opens the dialer on [raw], always with +91 for an Indian mobile. False
 * when there is no number or no dialer.
 */
export async function dialIndian(raw: string): Promise<boolean> {
  const number = indianPhone(raw);
  if (number.length === 0) return false;
  try {
    await Linking.openURL(`tel:${number}`);
    return true;
  } catch (_) {
    return false;
  }
}
