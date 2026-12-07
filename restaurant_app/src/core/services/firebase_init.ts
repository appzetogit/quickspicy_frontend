import firebase from '@react-native-firebase/app';

import { AppConstants } from '../../config/constants/app_constants';

/**
 * The one way this app starts Firebase — main, the FCM service and the
 * background handler all call this rather than `firebase.initializeApp()`.
 *
 * RN: the default app is created natively from google-services.json; if that
 * failed, falls back to [AppConstants.firebaseOptions]. Safe to call any
 * number of times. Never throws: push is a feature, and a Play-Services-less
 * phone must still open the app.
 */
export async function ensureFirebaseInitialized(): Promise<boolean> {
  if (firebase.apps.length > 0) return true;
  console.log('[FIREBASE] default init failed: no native config — using AppConstants');
  const options = AppConstants.firebaseOptions;
  if (options == null) return false;
  try {
    await firebase.initializeApp(options);
    return true;
  } catch (e) {
    console.log(`[FIREBASE] init failed: ${e}`);
    return false;
  }
}
