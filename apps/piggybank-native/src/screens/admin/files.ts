import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';

// Pick a file on the phone and read it as base64 for an upload. The server checks the type from the bytes, so the name means nothing.
async function b64(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onloadend = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = () => rej(new Error('The file could not be read.'));
    r.readAsDataURL(blob);
  });
}
/** A photo or video from the library, or the camera. */
export async function pickMedia(source: 'library' | 'camera', kinds: Array<'images' | 'videos'>): Promise<string | null> {
  const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error(source === 'camera' ? 'Allow the camera in Settings to take a picture.' : 'Allow photos in Settings to choose a file.');
  const o = { mediaTypes: kinds, quality: 0.9 } as const;
  const r = source === 'camera' ? await ImagePicker.launchCameraAsync(o) : await ImagePicker.launchImageLibraryAsync(o);
  const a = r.canceled ? null : r.assets[0];
  return a ? b64(a.uri) : null;
}
/** A PDF from the phone's files. */
export async function pickPdf(): Promise<string | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
  const a = r.canceled ? null : r.assets[0];
  return a ? b64(a.uri) : null;
}
