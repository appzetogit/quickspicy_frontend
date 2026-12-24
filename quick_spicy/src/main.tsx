/**
 * Port of main.dart: Firebase init, FCM background handler, ads init, fonts,
 * then the app root.
 */
import React from 'react';
import messaging from '@react-native-firebase/messaging';
import mobileAds from 'react-native-google-mobile-ads';
import * as SplashScreenNative from 'expo-splash-screen';
// The nine upright weights, each file named on its own: the package index
// pulls in the italics too (another nine files), which nothing uses.
import { useFonts } from '@expo-google-fonts/poppins/useFonts';
const Poppins_100Thin = require('@expo-google-fonts/poppins/Poppins_100Thin.ttf');
const Poppins_200ExtraLight = require('@expo-google-fonts/poppins/Poppins_200ExtraLight.ttf');
const Poppins_300Light = require('@expo-google-fonts/poppins/Poppins_300Light.ttf');
const Poppins_400Regular = require('@expo-google-fonts/poppins/Poppins_400Regular.ttf');
const Poppins_500Medium = require('@expo-google-fonts/poppins/Poppins_500Medium.ttf');
const Poppins_600SemiBold = require('@expo-google-fonts/poppins/Poppins_600SemiBold.ttf');
const Poppins_700Bold = require('@expo-google-fonts/poppins/Poppins_700Bold.ttf');
const Poppins_800ExtraBold = require('@expo-google-fonts/poppins/Poppins_800ExtraBold.ttf');
const Poppins_900Black = require('@expo-google-fonts/poppins/Poppins_900Black.ttf');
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
