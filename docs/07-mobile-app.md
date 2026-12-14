# 7. The mobile app: iOS, Android and web

The app (`app/`) is one Expo (React Native) codebase that builds for **iOS, Android and the web (PWA)**. It holds no secrets and runs no models: it signs in, stores a session token in the Keychain/Keystore, and talks to your server.

## Two ways to ship it

**A. One app, many organizations (the default).** People install Outpost and connect by scanning a QR code (`https://<server>/join`) or typing the deployment URL. The same build works for TAMU, a hospital and someone's home server. This is what the public open-source build is for.

**B. Your own branded app.** Your org publishes "Aggie Agent" under its developer account, locked to its deployment. People never see a Connect screen. Everything is set in `app/app.config.ts` via environment variables:

| Variable | Example | Effect |
|---|---|---|
| `OUTPOST_APP_NAME` | `Aggie Agent` | Name under the icon |
| `OUTPOST_BUNDLE_ID` | `edu.tamu.agent` | iOS bundle id and Android package |
| `OUTPOST_SCHEME` | `aggieagent` | Deep-link scheme; register `aggieagent://auth` with your IdP |
| `OUTPOST_DEFAULT_URL` | `https://agents.tamu.edu` | Pre-filled deployment |
| `OUTPOST_LOCK_TO_URL` | `1` | Skip the Connect screen; can't be pointed elsewhere |
| `EAS_PROJECT_ID` | (from `eas init`) | Needed for push through Expo |

Replace the icons in `app/assets/`. If you change the scheme, set `APP_SCHEME` on the server too.

## Develop

```bash
npm run app                 # then: i (iOS Simulator), a (Android emulator), w (web)
```
On a phone, Expo Go works for everything except push notifications and a custom scheme; use a development build for those (`npx expo run:ios` / `run:android`, or `eas build --profile development`).

## Build for the stores

You need an [Apple Developer account](https://developer.apple.com/programs/) ($99/year; organizations need a D-U-N-S number) and a [Google Play Console account](https://play.google.com/console) ($25 once). Universities often already have one; ask your app or communications office before creating another.

```bash
npm install -g eas-cli
cd app
eas login
eas init                                   # creates the EAS project; put its id in EAS_PROJECT_ID
eas build:configure                        # creates eas.json
```

Put your branding in `eas.json` so builds are reproducible:

```json
{
  "build": {
    "production": {
      "env": {
        "OUTPOST_APP_NAME": "Aggie Agent",
        "OUTPOST_BUNDLE_ID": "edu.tamu.agent",
        "OUTPOST_SCHEME": "aggieagent",
        "OUTPOST_DEFAULT_URL": "https://agents.tamu.edu",
        "OUTPOST_LOCK_TO_URL": "1",
        "EAS_PROJECT_ID": "<id>"
      }
    }
  }
}
```

**iOS**
```bash
eas build --platform ios --profile production     # EAS creates certificates and the provisioning profile
eas submit --platform ios                          # uploads to App Store Connect → TestFlight
```
Test with TestFlight (internal testers get builds in minutes), then submit for review. For an org-only app, consider **Unlisted distribution** (public App Store, link-only) or **Apple Business Manager custom apps** (private to your org's managed devices). App Review will need a way in: give them a demo account on a review deployment or a dev-sign-in review server.

**Android**
```bash
eas build --platform android --profile production  # produces an .aab
eas submit --platform android                       # to an internal testing track
```
For an org-only app, publish as a **private app in Managed Google Play** from your EMM/MDM, or use internal/closed testing tracks.

**Without EAS:** `npx expo prebuild` generates native `ios/` and `android/` projects you can open in Xcode and Android Studio and build in your own CI.

## The web app (PWA)

```bash
npm run export:web -w app      # writes app/dist
```
The server serves `app/dist` at its root automatically (the Docker image includes it), so `https://agents.example.edu` *is* the web app. People can **Add to Home Screen** on iOS and Android. Limits: on iOS, web push only works for home-screen web apps and isn't wired up yet; the PWA updates live only while open. The agent itself is unaffected, since it runs on the server.

## Push notifications

The app registers its Expo push token with your server after sign-in (`POST /api/devices`). The server sends through Expo's push service, which forwards to APNs and FCM.

Setup:
1. `EAS_PROJECT_ID` in the app's build env.
2. iOS: EAS generates the APNs key during `eas build` (or upload your own in `eas credentials`).
3. Android: create a Firebase project, add the Android app with your package name, and upload the FCM V1 service-account key with `eas credentials`.
4. Server: `PUSH_PROVIDER=expo`, and optionally `EXPO_ACCESS_TOKEN` if you enable enhanced push security in Expo.

### Push without Expo's relay

If your policies forbid a third-party relay, send to APNs and FCM directly: get native device tokens in the app (`Notifications.getDevicePushTokenAsync()`, register with `provider: "apns"` or `"fcm"`), and add a sender in `server/src/push.ts` that signs APNs requests with your `.p8` key and calls the FCM HTTP v1 API with a service account. The protocol already has the `provider` field for this; the server-side sender is on the [roadmap](roadmap.md). With `PUSH_PRIVACY=minimal` the relay only ever sees generic text either way.

## Security features in the app

- Session token in the iOS Keychain / Android Keystore (`expo-secure-store`); `localStorage` on web.
- Optional **Face ID / fingerprint lock** when the app comes to the foreground (Settings).
- No inference keys, IdP secrets or org credentials in the app. A lost phone is handled by revoking its session.

## Checklist

- [ ] Branded values in `eas.json` (or using the generic app)
- [ ] Redirect URI `<scheme>://auth` registered with your IdP
- [ ] TestFlight / internal track build signs in against your real deployment
- [ ] Push arrives on a physical device for an approval
- [ ] PWA served from your deployment URL

Next: [deploy](08-deploy.md).
