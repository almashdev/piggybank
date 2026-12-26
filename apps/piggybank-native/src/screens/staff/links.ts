import { Alert, Linking } from 'react-native';

/** Opens a web address in the browser. Anything that is not a web address is left alone. */
export function openLink(url: string | null | undefined): void {
  if (url && /^https?:\/\/\S+$/.test(url)) Linking.openURL(url).catch(() => Alert.alert('That page did not open', url));
}
