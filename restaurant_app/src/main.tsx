/**
 * Port of main.dart: global error handlers, Firebase init, FCM background
 * handler, fonts, then the app root.
 */
import React from 'react';
import messaging from '@react-native-firebase/messaging';
import * as SplashScreenNative from 'expo-splash-screen';
import {
  useFonts,
  Poppins_100Thin,
  Poppins_200ExtraLight,
  Poppins_300Light,
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_800ExtraBold,
  Poppins_900Black,
} from '@expo-google-fonts/poppins';
import { FoodUserApplication } from './app';
import { ensureFirebaseInitialized } from './core/services/firebase_init';
import { firebaseMessagingBackgroundHandler } from './core/services/fcm_service';

declare const ErrorUtils: {
  getGlobalHandler(): (error: unknown, isFatal?: boolean) => void;
  setGlobalHandler(handler: (error: unknown, isFatal?: boolean) => void): void;
};

export function main() {
  void SplashScreenNative.preventAutoHideAsync().catch(() => {});

  // Catches everything else (async errors outside a caught promise) so a
  // stray exception can't reach the platform as a fatal crash. In debug the
  // default handler still shows it (FlutterError.presentError).
  // RN: no zones — this one handler also covers runZonedGuarded's
  // 'Uncaught zone error: …' path.
  const defaultHandler = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    console.error(`Uncaught error (fatal=${isFatal}): ${error}\n${(error as Error | null)?.stack ?? ''}`);
    if (__DEV__) defaultHandler(error, isFatal);
  });

  try {
    // Must be registered outside of the React tree. The default Firebase app
    // is created natively from google-services.json; ensureFirebaseInitialized
    // only falls back to AppConstants when that failed.
    messaging().setBackgroundMessageHandler(firebaseMessagingBackgroundHandler);
  } catch (e) {
    // On devices with missing/outdated Google Play Services (common on
    // budget phones) this can throw. Push notifications simply won't work if
    // this fails; that beats a crash on every open.
    if (__DEV__) console.log(`Firebase init failed: ${e}`);
  }
  void ensureFirebaseInitialized().catch((e) => {
    if (__DEV__) console.log(`Firebase init failed: ${e}`);
  });

  return function Root() {
    const [loaded, fontError] = useFonts({
      Poppins_100Thin,
      Poppins_200ExtraLight,
      Poppins_300Light,
      Poppins_400Regular,
      Poppins_500Medium,
      Poppins_600SemiBold,
      Poppins_700Bold,
      Poppins_800ExtraBold,
      Poppins_900Black,
    });
    if (fontError) console.error(`Font load failed: ${fontError}`);
    React.useEffect(() => {
      if (loaded) void SplashScreenNative.hideAsync().catch(() => {});
    }, [loaded]);
    if (!loaded) return null;
    return <FoodUserApplication />;
  };
}
