/**
 * Port of main.dart: Firebase init, FCM background handler, ads init, fonts,
 * then the app root.
 */
import React from 'react';
import messaging from '@react-native-firebase/messaging';
import mobileAds from 'react-native-google-mobile-ads';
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
import { FoodUserApplication } from './food_user_application';
import { ensureFirebaseInitialized, firebaseMessagingBackgroundHandler } from './platform/notifications/push_service';

export function main() {
  console.log('[APP] App Started');
  void SplashScreenNative.preventAutoHideAsync().catch(() => {});

  void ensureFirebaseInitialized().then((ok) => {
    if (ok) console.log('[APP] Firebase Initialized');
  });

  try {
    // Must be registered outside of the React tree.
    messaging().setBackgroundMessageHandler(firebaseMessagingBackgroundHandler);
    console.log('[FCM] Background Handler Registered');
  } catch (e) {
    console.log(`[FCM] Background Handler Registration failed: ${e}`);
  }

  // Ads on the tracking page. Not awaited.
  void mobileAds()
    .initialize()
    .catch(() => {});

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
