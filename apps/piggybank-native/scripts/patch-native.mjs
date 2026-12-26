// expo-quick-actions 6.0.2 does not compile with the Kotlin of Expo 58: the answer type of setIcon has to be written out.
// Runs after npm install. When a newer version changes the line, this stops and says so: then delete this file.
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../node_modules/expo-quick-actions/android/src/main/java/expo/modules.quickactions/ExpoAppIconModule.kt', import.meta.url);
const was = 'Function("setIcon") {', now = 'Function<Any?, String?>("setIcon") {';
const text = readFileSync(file, 'utf8');
if (!text.includes(now)) {
  if (!text.includes(was)) throw new Error('expo-quick-actions changed: check whether scripts/patch-native.mjs is still needed.');
  writeFileSync(file, text.replace(was, now));
}
// Film branch only: the hard edge under the iPhone's bar, before it is in a kit version.
const bar = new URL('../node_modules/@almash/kit/dist/native-app/rn/system-bar.ios.js', import.meta.url), look = readFileSync(bar, 'utf8');
if (!look.includes("top: 'automatic'")) throw new Error('the bar changed');
writeFileSync(bar, look.replace("top: 'automatic'", "top: 'hard'"));
