import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { frameOrigin, staysInFrame } from './rules';

// The one web view in the app, and its only job: the card issuer's own display page, for 60 seconds, after the PIN. The card
// number, expiry and code are drawn by the issuer inside this frame. The app gets nothing back from it: no messages, no
// injected script, no cookies kept, no cache. It cannot leave the issuer's address. A test keeps it the only web view.
export function IssuerFrame({ url, color, background, onFail }: { url: string; color: string; background: string; onFail: () => void }) {
  const origin = useRef(frameOrigin(url)).current;
  const [ready, setReady] = useState(false);
  if (!origin) return <Text style={{ color }}>The card issuer's page did not open. Hide it and try again.</Text>;
  return (
    <View style={[s.box, { backgroundColor: background }]}>
      <WebView source={{ uri: url }} originWhitelist={[origin]} onShouldStartLoadWithRequest={(r) => staysInFrame(origin, r.url)} incognito cacheEnabled={false} sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} setSupportMultipleWindows={false}
        allowsBackForwardNavigationGestures={false} allowsLinkPreview={false} allowFileAccess={false} saveFormDataDisabled geolocationEnabled={false} mediaPlaybackRequiresUserAction webviewDebuggingEnabled={false} accessibilityLabel="Card details from the card issuer"
        onLoadEnd={() => setReady(true)} onError={onFail} onHttpError={onFail} style={{ flex: 1, backgroundColor: background }} />
      {ready ? null : <View style={[StyleSheet.absoluteFill, s.mid]}><ActivityIndicator color={color} accessibilityLabel="Opening the card issuer's page" /></View>}
    </View>
  );
}
const s = StyleSheet.create({ box: { height: 260, borderRadius: 16, overflow: 'hidden' }, mid: { alignItems: 'center', justifyContent: 'center' } });
