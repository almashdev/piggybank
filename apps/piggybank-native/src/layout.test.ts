import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { frameOf, RAIL } from './ui/frame.ts';

const root = join(import.meta.dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const files = (d: string): string[] => readdirSync(join(root, d)).flatMap((f) => { const p = join(d, f); return statSync(join(root, p)).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f) ? [p] : []; });
const code = [...files('src'), ...files('modules'), 'App.tsx', 'index.ts'];
const at = (w: number, h: number, e: Partial<{ left: number; right: number; top: number; bottom: number }> = {}) => frameOf(w, h, { left: 0, right: 0, top: 0, bottom: 0, ...e });

test('iPhone Duo: one column folded, two halves open that meet at the fold, one column open and turned', () => {
  assert.deepEqual([at(466, 678, { right: 84, bottom: 34 }).tabs, at(466, 678, { right: 84, bottom: 34 }).two], ['bar', false]);
  const open = at(951, 669, { right: 84, bottom: 34 });
  assert.deepEqual([open.tabs, open.two, open.half], ['rail', true, true]);
  assert.ok(Math.abs(RAIL + open.list - 951 / 2) <= 2, 'the line between the halves lies in the fold');
  const turned = at(669, 951, { top: 82, bottom: 34 });
  assert.deepEqual([turned.tabs, turned.two, turned.half], ['bar', false, false]);
  assert.deepEqual([at(469, 669, { bottom: 34 }).tabs, at(469, 669, { bottom: 34 }).two], ['bar', false]);
});
test('phones and iPads follow the width of their window, not what they are', () => {
  for (const [w, h] of [[375, 667], [393, 852], [440, 956], [507, 1366], [678, 1024]] as const) assert.deepEqual([at(w, h).tabs, at(w, h).two], ['bar', false], `${w}`);
  assert.deepEqual([at(852, 393, { left: 59, right: 59 }).tabs, at(852, 393, { left: 59, right: 59 }).two], ['rail', false]);
  assert.deepEqual([at(1024, 1366).tabs, at(1024, 1366).two, at(1024, 1366).half], ['rail', true, false]);
  assert.deepEqual([at(1366, 1024).tabs, at(1366, 1024).two, at(1366, 1024).half], ['side', true, false]);
});
test('no part is ever squeezed: every width keeps a list of 370 or more beside a page of 370 or more', () => {
  for (let w = 320; w < 1500; w++) for (const right of [0, 84]) { const f = at(w, 700, { right }); if (f.two) assert.ok(f.list >= 370 && f.room - f.list >= 370, `${w}`); else assert.ok(f.room >= 230); }
});
test('side by side, the parts fill the window to its edge: the edge the phone keeps free is counted once', () => {
  for (let w = 740; w < 1500; w++) for (const [left, right] of [[0, 0], [0, 84], [59, 59]] as const) { const f = at(w, 700, { left, right }); if (f.two) assert.equal(left + f.nav + f.list + f.side, w, `${w}`); }
  assert.match(read('src/nav.tsx'), /half \? \{ width: side \}/);
});
test('nothing asks what device it is, reads the window once, or locks the way it is held', () => {
  for (const f of code) {
    const s = read(f);
    assert.doesNotMatch(s, /Dimensions\.get|Platform\.isPad|isTablet|expo-screen-orientation|lockAsync|InteractionManager|react-native\/Libraries/, f);
    assert.doesNotMatch(s, /\b(TouchableOpacity|TouchableHighlight|TouchableWithoutFeedback)\b/, f);
    // a file is written before the next line reads or shares it
    assert.doesNotMatch(s, /(?<!await )\bf(ile)?\.write\(/, f);
  }
});
test('the pages stay where they are when the tabs move: moving the bar before them would lose every list its place', () => {
  assert.doesNotMatch(read('src/shell.tsx'), /tabBarPosition/);
  assert.match(read('src/shell.tsx'), /sceneStyle: \{ paddingLeft: free/);
});
test('a pull counts only from the top of a list and never with a sheet open', () => {
  const s = read('src/ui/PullActions.tsx');
  assert.match(s, /began\.current = top\.current && !pullHeld\(\)/); assert.match(s, /onMoveShouldSetPanResponder: \(_e, g\) => began\.current && top\.current && !pullHeld\(\)/);
  assert.match(read('src/ui/ui.tsx'), /usePullHold\(open\)/);
});
test('the phone build: every way up, the frameworks and Kotlin that Firebase needs, one alert each', () => {
  const app = JSON.parse(read('app.json')).expo, plugins = app.plugins as Array<string | [string, any]>;
  assert.deepEqual(app.ios.infoPlist.UISupportedInterfaceOrientations, ['UIInterfaceOrientationPortrait', 'UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight']);
  assert.equal(app.ios.infoPlist['UISupportedInterfaceOrientations~ipad'].length, 4); assert.equal(app.ios.requireFullScreen, false); assert.equal(app.ios.supportsTablet, true);
  const build = plugins.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties')![1] as { ios: Record<string, string>; android: Record<string, string> };
  assert.deepEqual(build.ios, { useFrameworks: 'dynamic', deploymentTarget: '16.4' }); assert.ok(Number(build.android.kotlinVersion!.split('.').slice(0, 2).join('.')) >= 2.4);
  // the phone shows an alert that arrives in the open app by itself: the app never adds a copy
  for (const f of code) assert.doesNotMatch(read(f), /scheduleNotificationAsync|presentNotificationAsync/, f);
});
test('a shortcut on the icon that starts the app is asked for once', () => {
  // the kit's hook follows it once; its config plugin keeps the one that started the app on an iPhone
  assert.match(read('App.tsx'), /useQuickActions\(QuickActions, QUICK, roles, openUrl, ready\)/);
  assert.match(read('node_modules/@almash/kit/src/native-app/rn/glance/useGlance.ts'), /const first = opened \? null : quickPath\(mod\.initial\);/);
  assert.equal(JSON.parse(read('app.json')).expo.plugins[0][0], '@almash/kit/native-app/glance-plugin');
});
test('an error is reported to our own site, never from the sample build', () => {
  assert.match(read('index.ts'), /if \(!isSample\) startErrorReports\(\{ url: 'https:\/\/piggybank\.cards\/api\/track'/);
});
test("the native code of the app's own modules is in the repository and in the store build", () => {
  // "ios/" without the first slash also hid modules/<name>/ios
  for (const f of ['.gitignore', '.easignore']) assert.doesNotMatch(read(f), /^(ios|android)\/?$/m, f);
});
test('the bar at the top never holds an empty button, and nothing floats over a page', () => {
  // iOS 26 draws a round glass button round every bar item: one that draws nothing showed as an empty circle. A button this person
  // does not have is null, and the bar leaves it out (bar-map.test.ts)
  const shell = read('src/shell.tsx');
  assert.match(shell, /side \|\| portals\.length < 2 \? null : \{/);
  // the chat is a button in that bar: a round button over the page would cover words and the arrows of rows
  assert.match(shell, /signin: customer \? null : \{/); assert.match(shell, /chat: chatOn \? \{[^}]+\} : null/);
  // one bar a page: no second one from the phone's own navigation
  assert.match(read('src/nav.tsx'), /screenOptions=\{\{ headerShown: false/); assert.doesNotMatch(read('src/nav.tsx') + shell, /headerRight|headerLeft/);
  for (const f of code.filter((x) => /src\/(screens|shell|nav)/.test(x))) assert.doesNotMatch(read(f), /position: 'absolute'[^}]*bottom: (?!0)[^}]*right:|position: 'absolute'[^}]*right: [^}]*bottom: (?!0)/, f);
});
test('the parts that come from the kit whole have their colours: without them the app did not open', () => {
  assert.match(read('src/ui/theme.tsx'), /<KitTheme theme=\{kit\}>\{children\}<\/KitTheme>/);
  assert.match(read('App.tsx'), /<ThemeProvider>[\s\S]*<Main \/>[\s\S]*<\/ThemeProvider>/);
});
test('the live map asks for itself while it is open, and a bug report leaves with the team sign-out', () => {
  assert.match(read('src/screens/staff/StaffVisitors.tsx'), /ask=\{askMap\}/);
  const u = read('src/uploads.ts');
  assert.match(u, /'bug-shot': 'team'/); assert.match(u, /if \(side === 'team'\) for \(const f of uploads\.finishes\.filter\(\(x\) => x\.kind === 'bug-report'/);
});
test('a page on top of another always has its way back: asked as a state, never once while the page opens', () => {
  assert.match(read('src/nav.tsx'), /const over = useNavigationState\(\(s\) => s\.routes\[0\]\?\.key !== route\.key\)/);
  assert.doesNotMatch(read('src/nav.tsx'), /deep = [^;]*canGoBack\(/);
});
