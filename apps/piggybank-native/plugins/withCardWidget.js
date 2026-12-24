// Only with PB_WIDGET=1 (app.config.js): puts the widget's native code where the build finds it (modules/card-widget, not in git)
// and names the Android widget in the manifest. Without the flag none of it is in the app.
const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');
const copy = (platform) => [platform, (c) => {
  const root = c.modRequest.projectRoot;
  fs.rmSync(path.join(root, 'modules/card-widget'), { recursive: true, force: true });
  fs.cpSync(path.join(root, 'widget/module'), path.join(root, 'modules/card-widget'), { recursive: true });
  return c;
}];
module.exports = (config) => {
  config = withDangerousMod(config, copy('android'));
  config = withDangerousMod(config, copy('ios'));
  return withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    app.receiver = (app.receiver ?? []).filter((r) => r.$['android:name'] !== 'cards.piggybank.widget.CardWidgetProvider');
    app.receiver.push({ $: { 'android:name': 'cards.piggybank.widget.CardWidgetProvider', 'android:exported': 'false', 'android:label': '@string/card_widget_name' },
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] }],
      'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': '@xml/card_widget_info' } }] });
    return c;
  });
};
