// The Android alert look: the Firebase library and expo-notifications both name an icon, a colour and a channel in the
// manifest, and the build stops on two different answers. This keeps the app's own: the white PiggyBank shape, tinted pink, in
// the "alerts" channel. Without it an alert that arrives while the app is closed shows a plain grey or black square.
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');
const NAMES = { 'com.google.firebase.messaging.default_notification_icon': 'android:resource', 'com.google.firebase.messaging.default_notification_color': 'android:resource', 'com.google.firebase.messaging.default_notification_channel_id': 'android:value' };
const VALUE = { 'com.google.firebase.messaging.default_notification_icon': '@drawable/notification_icon', 'com.google.firebase.messaging.default_notification_color': '@color/notification_icon_color', 'com.google.firebase.messaging.default_notification_channel_id': 'alerts' };
module.exports = (config) => withAndroidManifest(config, (c) => {
  c.modResults.manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
  app['meta-data'] = (app['meta-data'] ?? []).filter((m) => !(m.$['android:name'] in NAMES));
  for (const [name, attr] of Object.entries(NAMES)) app['meta-data'].push({ $: { 'android:name': name, [attr]: VALUE[name], 'tools:replace': attr } });
  return c;
});
