import type { CapacitorConfig } from '@capacitor/cli';

/** Android-schil om dezelfde web-app (DESIGN §2a, §8.2). Zie docs/android.md. */
const config: CapacitorConfig = {
  appId: 'eu.bleeken.camperwijzer',
  appName: 'Camperwijzer',
  webDir: 'dist',
  plugins: {
    SplashScreen: {
      launchShowDuration: 3000,
      launchAutoHide: false, // initNative() verbergt het scherm zodra React draait
      backgroundColor: '#1f5f8b',
      showSpinner: false,
    },
    // Edge-to-edge: de webview loopt door achter status- en navigatiebalk (viewport-fit=cover
    // in index.html). 'css' zet ook --safe-area-inset-* variabelen, ook op oudere WebViews.
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
      style: 'DEFAULT', // volgt licht/donker van het systeem
    },
    FirebaseAuthentication: {
      skipNativeAuth: false,
      providers: ['google.com'],
    },
    FirebaseMessaging: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
