# MintoFood — React Native

React Native (Expo SDK 52, RN 0.76, TypeScript) port of the Flutter app in `../minto_user`.
Same screens, same UI values, same behaviour; same backend (`https://api.mintofood.com/api/v1`),
same package id (`com.minto.user`), same Firebase project.

## Run

The app uses native modules (Firebase, Razorpay, Maps, AdMob, voice), so it runs as a
**development build**, not in Expo Go.

```bash
npm install
```

```bash
npx expo run:android
```

```bash
npx expo run:ios
```

`run:*` generates the `android/` / `ios/` folders (`expo prebuild`) on first use. After that,
`npm start` serves JS to the installed dev build.

Release builds: `eas build -p android` (or `npx expo prebuild` and build in Android Studio / Xcode).
Signing: the Flutter keystore (`../minto_user/android/app/appzetofooduser.jks`) can be reused via
`eas credentials` or `android/app/build.gradle` after prebuild.

## Configuration

Build-time values that Flutter read with `--dart-define` are read from `EXPO_PUBLIC_*` env vars
(see `src/core/constants/app_constants.ts`): `EXPO_PUBLIC_API_HOST`, `EXPO_PUBLIC_API_BASE_URL`,
`EXPO_PUBLIC_SOCKET_URL`, `EXPO_PUBLIC_ADMOB_BANNER_ID`, `EXPO_PUBLIC_ADMOB_NATIVE_ID`,
`EXPO_PUBLIC_BRAND_LOGO_URL`.

AdMob app ids in `app.json` are Google's test ids (same as the Flutter defaults) — replace them for release.
Google Maps key and Firebase files (`google-services.json`, `GoogleService-Info.plist`) were copied
from the Flutter project.

## Project layout

`src/` mirrors `lib/src/` file for file (same snake_case names, same exported identifiers):
`core/`, `data/`, `domain/`, `di/`, `platform/`, `presentation/`. Additions with no Dart counterpart:

| Path | What |
|---|---|
| `src/core/state/riverpod.ts` | Riverpod 3 compatible providers / notifiers / AsyncValue + React hooks (`useWatch`, `useListen`, `useProviderRef`, `ProviderScope`) |
| `src/ui/router.tsx` | go_router-style `router.push / go / pop` over React Navigation |
| `src/ui/overlay.tsx` | `showDialog`, `showModalBottomSheet`, `showSnackBar`, `insertOverlay` |
| `src/ui/Text.tsx`, `Icon.tsx`, `screen_util.ts`, `pop_scope.ts` | Poppins text, Flutter-named Material icons, ScreenUtil (`w/h/sp/r`), PopScope |

`CONVERSION_GUIDE.md` documents every Flutter → RN mapping used.

## Known differences from the Flutter app

RN platform limits, each marked `// RN:` in code:
- Grayscale (closed restaurants) and blur filters render only on Android with the New Architecture; elsewhere a faded / unfiltered fallback.
- No hero (shared-element) transition into food detail.
- Shimmer animates per skeleton box rather than one mask across a container.
- Carousels use native smooth scrolling instead of Flutter's exact easing curves.
- Order bill is shared as text (no file-share module); confetti uses `react-native-confetti-cannon` bursts.
- Edit-profile date picker is a hand-built replica of Flutter's Material picker; picked photos are not resized to 800px.
- Free-delivery pill colour per restaurant is stable but may differ from Flutter's (Dart string hash).
