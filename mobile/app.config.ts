import type { ExpoConfig } from 'expo/config';
import fs from 'node:fs';
import path from 'node:path';

// Firebase client file for push. Optional: without it the app still builds and runs, and
// checks for new notifications in the background instead (src/lib/push.ts).
const GOOGLE_SERVICES = './google-services.json';
const hasFirebase = fs.existsSync(path.join(__dirname, GOOGLE_SERVICES));

// CRM_ALLOW_HTTP=1 lets a test build talk to a CRM on http://10.0.2.2. Never set for release.
const allowHttp = process.env.CRM_ALLOW_HTTP === '1';

const config: ExpoConfig = {
  name: 'Enfinito CRM',
  slug: 'enfinito-crm',
  version: '1.0.0',
  scheme: 'enfinitocrm',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  platforms: ['android'],
  android: {
    package: 'com.enfinito.crm',
    versionCode: 1,
    adaptiveIcon: {
      backgroundColor: '#2157E0',
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    // Not on: before Android 16 it makes Back leave the app instead of going to the last page.
    predictiveBackGestureEnabled: false,
    allowBackup: false,
    permissions: ['CAMERA', 'POST_NOTIFICATIONS', 'USE_BIOMETRIC', 'VIBRATE'],
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
    ...(hasFirebase ? { googleServicesFile: GOOGLE_SERVICES } : {}),
  },
  plugins: [
    './plugins/with-release-signing.js',
    './plugins/with-short-paths.js',
    ['./plugins/with-accent-colour.js', { light: '#18181B', dark: '#5B85F0' }],
    ['expo-router', { sitemap: false }],
    'expo-secure-store',
    'expo-image',
    'expo-sharing',
    'expo-background-task',
    '@react-native-community/datetimepicker',
    ['expo-local-authentication', {}],
    ['expo-camera', { cameraPermission: 'Scan asset labels and photograph receipts.', recordAudioAndroid: false }],
    ['expo-image-picker', { microphonePermission: false }],
    [
      'expo-font',
      {
        android: {
          fonts: [
            {
              fontFamily: 'Inter',
              fontDefinitions: [
                { path: './node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf', weight: 400 },
                { path: './node_modules/@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf', weight: 500 },
                { path: './node_modules/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf', weight: 600 },
                { path: './node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf', weight: 700 },
              ],
            },
          ],
        },
      },
    ],
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 132,
        backgroundColor: '#FFFFFF',
        dark: { image: './assets/splash-icon.png', backgroundColor: '#09090B' },
      },
    ],
    ['expo-notifications', { icon: './assets/notification-icon.png', color: '#2157E0', defaultChannel: 'other' }],
    [
      'expo-build-properties',
      {
        android: {
          usesCleartextTraffic: allowHttp,
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
        },
      },
    ],
  ],
  experiments: { typedRoutes: false, reactCompiler: false },
  extra: { pushConfigured: hasFirebase },
};

export default config;
