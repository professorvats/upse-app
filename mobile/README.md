# Quiz Battle for Android

Install dependencies with `npm ci`. Run `npx expo start --go` and scan the QR code on the same network. Guest practice uses the live Quiz Battle API. Set `EXPO_PUBLIC_API_BASE` to a reachable development API for isolated testing.

## Google sign-in

An Android development or release build can use native Google sign-in. Register the package `com.quizbattel.practice` and its signing certificate fingerprint as an Android OAuth client. The Expo signing certificate used for this release has SHA-1 fingerprint `2C:B3:76:53:61:12:55:23:03:51:77:B3:1C:89:9F:43:B5:69:7A:9F`. Register the Play app-signing fingerprint for Play installs as well. The API must serve its web client ID at `/api/v1/account/config` and verify credentials at `/api/v1/account/google`. Expo Go supports guest practice.

## Play subscriptions

Use Google Play base plans that charge INR 599 monthly and INR 2,399 annually. Connect the Play application to RevenueCat and assign both base plans to the `plus` entitlement. Set the current offering’s monthly and annual packages and supply its public Android SDK key as `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` at build time. Only matching INR prices and periods appear. The premium feature summarizes accuracy by subject from returned quiz history. Restore purchases uses the device’s Google Play account. Verify buying, renewing, cancelling and restoring with a Play license tester before offering paid access.

## Release

The EAS project is [Quiz Battle](https://expo.dev/accounts/professorvats/projects/quizbattel). The preview profile builds an installable APK. The production profile builds an Android App Bundle. Publish the first bundle using Play Console. Use the [public privacy and deletion page](https://quizbattel.expo.app/mobile-privacy.html) for store listing fields. The source page lives in `frontend/public/mobile-privacy.html`.

## Checks

Run `npm test`, `npx eslint src`, `npx tsc --noEmit`, `npx expo-doctor` and `npx expo export --platform android`. The backend and pipeline test suites use `TEST_DATABASE_URL` to run their PostgreSQL cases.
