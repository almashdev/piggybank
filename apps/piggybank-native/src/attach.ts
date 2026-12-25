import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { evidenceCheck } from './account';

// A photo or a PDF a person chooses to send: from the camera, the phone's own photo picker, or Files. The server reads the type
// from the bytes again and keeps its own size limit.
export type Picked = { name: string; data: string } | { error: string } | null;
/** The phone's photo picker gives only the picture that is chosen, so it needs no permission; the camera does. */
export async function pickPhoto(camera: boolean): Promise<Picked> {
  if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return { error: 'Allow the camera in your phone settings to take a photo.' };
  const r = await (camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync)({ mediaTypes: ['images'], base64: true, quality: 0.7 });
  const a = r.canceled ? null : r.assets[0];
  return a?.base64 ? { name: a.fileName ?? 'photo.jpg', data: a.base64 } : null;
}
export async function pickFile(): Promise<Picked> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/jpeg', 'image/png'], copyToCacheDirectory: true });
  const a = r.canceled ? null : r.assets[0];
  if (!a) return null;
  const bad = evidenceCheck(a);
  if (bad) return { error: bad };
  const data = await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64 }).catch(() => '');
  return data ? { name: a.name, data } : { error: 'Could not read that file.' };
}
