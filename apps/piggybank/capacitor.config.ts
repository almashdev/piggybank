import type { CapacitorConfig } from '@capacitor/cli';

// The PiggyBank app for the App Store and Google Play (docs/apps/README.md). Copied from the platform's store app
// shell and re-branded. One app for every role: it opens piggybank.cards/app, which sends a signed-in cardholder to
// their account, a team member to the team portal, and anyone else to the home page. The site is the app's screens,
// so every release of the site reaches the app at once; only native changes need a store update.
//
// What the shell adds (Apple guideline 4.2, minimum functionality): push alerts through Firebase Cloud Messaging
// (APNs on iPhone), Face ID and fingerprint unlock for the cardholder account, deep links from emails (universal
// links and app links), the share sheet, haptics, a dark status bar and splash screen, and an offline screen bundled
// in the app (www/offline.html). The site finds the shell by the user agent below (src/lib/native/shell.ts).
// No camera and no location: this brand never asks for a document or a photo, so the app asks for neither permission.

const SITE = 'https://piggybank.cards';

/** The user agent token the site detects the app by. Keep in step with web/src/lib/native/shell.ts (APP_UA). */
export const APP_UA = 'PiggyBankApp/1';

const config: CapacitorConfig = {
  appId: 'cards.piggybank.app',
  appName: 'PiggyBank',
  webDir: 'www',
  backgroundColor: '#0b0b10',
  loggingBehavior: 'debug',
  server: {
    // the live site; /app routes to the right portal
    url: `${SITE}/app`,
    // pages the app keeps inside itself: the site and the bot check on forms. Every other link (the Telegram bot,
    // a block explorer, a partner's site) opens outside the app.
    allowNavigation: ['piggybank.cards', 'www.piggybank.cards', 'challenges.cloudflare.com'],
    // no connection, or the site did not answer: the bundled screen with Try again
    errorPath: 'offline.html',
    cleartext: false,
    androidScheme: 'https'
  },
  ios: {
    appendUserAgent: `${APP_UA} ios`,
    contentInset: 'automatic',
    backgroundColor: '#0b0b10',
    // the web inspector only in debug builds
    webContentsDebuggingEnabled: false,
    // universal links and push alerts are handled by Capacitor's AppDelegate proxy (scripts/native-setup.mjs)
    handleApplicationNotifications: true
  },
  android: {
    appendUserAgent: `${APP_UA} android`,
    backgroundColor: '#0b0b10',
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
    captureInput: true
  },
  plugins: {
    SplashScreen: {
      // hidden by the site once the first page has painted (the site's app shell), at most 4 s
      launchShowDuration: 4000,
      launchAutoHide: true,
      launchFadeOutDuration: 200,
      backgroundColor: '#0b0b10',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
      splashFullScreen: false,
      splashImmersive: false
    },
    StatusBar: {
      // light text and icons on the dark header
      style: 'DARK',
      backgroundColor: '#0b0b10',
      overlaysWebView: false
    },
    SystemBars: {
      insetsHandling: 'css',
      style: 'DARK'
    },
    FirebaseMessaging: {
      // an alert that arrives while the app is open still shows as a banner, with its sound
      presentationOptions: ['alert', 'badge', 'sound']
    },
    CapacitorHttp: { enabled: false },
    CapacitorCookies: { enabled: false }
  },
  experimental: {
    ios: {
      spm: {
        // @capacitor-firebase/messaging's Swift package identity (its README, Capacitor CLI 8.4 and later)
        packageOptions: { '@capacitor-firebase/messaging': { symlink: true } }
      }
    }
  }
};

export default config;
