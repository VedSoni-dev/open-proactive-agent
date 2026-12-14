/**
 * White-label settings for your organization's build of the app. This is the one file to change.
 *
 * Every value can come from an environment variable, so CI (or `eas build`) can produce
 * a branded build without editing code:
 *
 *   OUTPOST_APP_NAME     Name under the icon, e.g. "Aggie Agent"           (default "Outpost")
 *   OUTPOST_BUNDLE_ID    iOS bundle id + Android package, e.g. edu.tamu.agent (default "org.example.outpost")
 *   OUTPOST_SCHEME       Deep-link scheme used for sign-in redirects        (default "outpost")
 *   OUTPOST_DEFAULT_URL  Deployment URL pre-filled on the Connect screen    (default empty)
 *   OUTPOST_LOCK_TO_URL  "1" to lock the app to OUTPOST_DEFAULT_URL, or a URL to lock to.
 *                        A locked app skips the Connect screen and can't be pointed elsewhere.
 *   EAS_PROJECT_ID       Your EAS project id; needed for push notifications through Expo.
 *
 * If you change OUTPOST_SCHEME, also register `<scheme>://auth` as a redirect URI in your IdP.
 */
import type { ExpoConfig } from 'expo/config';

const name = process.env.OUTPOST_APP_NAME || 'Outpost';
const bundleId = process.env.OUTPOST_BUNDLE_ID || 'org.example.outpost';
const scheme = process.env.OUTPOST_SCHEME || 'outpost';
const defaultUrl = process.env.OUTPOST_DEFAULT_URL || '';
const lock = process.env.OUTPOST_LOCK_TO_URL || '';
const lockToUrl = lock === '1' || lock === 'true' ? defaultUrl : lock;

const config: ExpoConfig = {
  name,
  slug: 'outpost',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  scheme,
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
    bundleIdentifier: bundleId,
    infoPlist: {
      NSFaceIDUsageDescription: `${name} uses Face ID to keep your agent private.`,
    },
  },
  android: {
    package: bundleId,
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    favicon: './assets/favicon.png',
    output: 'single',
    name,
    shortName: name,
  },
  plugins: [
    'expo-router',
    'expo-web-browser',
    'expo-secure-store',
    'expo-image',
    ['expo-camera', { cameraPermission: `${name} uses the camera to scan your organization's QR code.` }],
    'expo-notifications',
    ['expo-local-authentication', { faceIDPermission: `${name} uses Face ID to keep your agent private.` }],
  ],
  extra: {
    defaultUrl,
    lockToUrl,
    eas: process.env.EAS_PROJECT_ID ? { projectId: process.env.EAS_PROJECT_ID } : undefined,
  },
};

export default config;
