import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { evidenceCheck } from './account';

// A file a person chooses that is no photo of the many-photos picker (uploads.ts): a PDF from Files, or the picture or video of a
// post. The server reads the type from the bytes again and keeps its own size limit.
export type Picked = { uri: string; name: string; type: string; size?: number };
/** A PDF, JPEG or PNG from Files; null when nothing was chosen. */
export async function pickFile(maxMb: number): Promise<Picked | { error: string } | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/jpeg', 'image/png'], copyToCacheDirectory: true });
  const a = r.canceled ? null : r.assets[0];
  if (!a) return null;
  const bad = evidenceCheck(a, maxMb);
  return bad ? { error: bad } : { uri: a.uri, name: a.name, type: a.mimeType ?? 'application/pdf', size: a.size };
}
/** One photo or video from the library, or the camera. The phone's own photo picker needs no permission; the camera does.
 *  An iPhone photo comes as a JPEG: the server takes no HEIC. */
export async function pickMedia(source: 'library' | 'camera', kinds: Array<'images' | 'videos'>): Promise<Picked | { error: string } | null> {
  if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return { error: 'Allow the camera in your phone settings to take a picture.' };
  const r = await (source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync)({ mediaTypes: kinds, quality: 0.9, ...(kinds.includes('videos') ? {} : { preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible }) });
  const a = r.canceled ? null : r.assets[0];
  return a ? { uri: a.uri, name: a.fileName ?? '', type: a.mimeType ?? (a.type === 'video' ? 'video/mp4' : 'image/jpeg'), size: a.fileSize } : null;
}
