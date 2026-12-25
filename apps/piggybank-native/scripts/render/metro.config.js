// Render tool only (copied into the work folder by build.sh): native parts become small web stand-ins.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');
const c = getDefaultConfig(__dirname);
const S = path.join(__dirname, 'render-stubs');
const map = { 'expo-secure-store': 'secure-store.js', 'expo-notifications': 'notifications.js', 'expo-local-authentication': 'local-auth.js', '@react-native-firebase/messaging': 'messaging.js', 'expo-haptics': 'haptics.js',
  'react-native-webview': 'webview.js', 'expo-file-system': 'files.js', 'expo-screen-capture': 'nothing.js', 'expo-quick-actions': 'nothing.js', 'expo-widgets': 'nothing.js', 'expo-network': 'nothing.js', 'expo-system-ui': 'nothing.js', 'expo-sharing': 'nothing.js', 'expo-device': 'nothing.js' };
const demo = process.env.PB_DEMO === '1';
const file = (n) => ({ type: 'sourceFile', filePath: path.join(S, n) });
c.resolver.resolveRequest = (ctx, name, platform) => {
  if (!demo && /(^|\/)answers\.json$/.test(name)) return { type: 'empty' };
  if (platform !== 'web') return ctx.resolveRequest(ctx, name, platform);
  if (map[name]) return file(map[name]);
  const r = ctx.resolveRequest(ctx, name, platform), from = ctx.originModulePath;
  if (r.filePath && !from.startsWith(S)) {
    if (/react-native-web\/dist\/(cjs\/)?exports\/useWindowDimensions\/index\.js$/.test(r.filePath)) return file('useWindowDimensions.js');
    // text at the phone's larger sizes, and the phone's question boxes: react-native-web has neither
    if (/react-native-web\/dist\/(cjs\/)?exports\/Text\/index\.js$/.test(r.filePath)) return file('Text.js');
    if (/react-native-web\/dist\/(cjs\/)?exports\/Alert\/index\.js$/.test(r.filePath)) return file('Alert.js');
  }
  return r;
};
module.exports = c;
