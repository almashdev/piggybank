import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { evidenceCheck } from './account';

// A file a person chooses that is no photo of the many-photos picker (uploads.ts): a PDF from Files, or the picture or video of a
// post. The server reads the type from the bytes again and keeps its own size limit.
export type Picked = { uri: string; name: string; type: string; size?: number };
/** A file that cannot be sent, by its name. */
export type Problem = { error: string; name?: string };
/** What is wrong, with the names of the files it is about: "a.pdf, b.pdf: The file is too large." */
export function problemWords(all: Problem[]): string | null {
  const by = new Map<string, string[]>();
  for (const p of all) by.set(p.error, [...(by.get(p.error) ?? []), ...(p.name ? [p.name] : [])]);
  return [...by].map(([e, names]) => (names.length ? `${names.join(', ')}: ${e}` : e)).join('\n') || null;
}
const checked = (a: DocumentPicker.DocumentPickerAsset, maxMb: number): Picked | Problem => {
  const bad = evidenceCheck(a, maxMb);
  return bad ? { error: bad, name: a.name } : { uri: a.uri, name: a.name, type: a.mimeType ?? 'application/pdf', size: a.size };
};
const fromFiles = async (multiple: boolean) => {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/jpeg', 'image/png'], copyToCacheDirectory: true, multiple });
  return r.canceled ? [] : r.assets;
};
/** A PDF, JPEG or PNG from Files; null when nothing was chosen. */
export async function pickFile(maxMb: number): Promise<Picked | { error: string } | null> {
  const a = (await fromFiles(false))[0];
  return a ? checked(a, maxMb) : null;
}
/** Several from Files at once, for a place that takes several. */
export async function pickFiles(maxMb: number): Promise<Array<Picked | Problem>> {
  return (await fromFiles(true)).map((a) => checked(a, maxMb));
}
const asPicked = (a: ImagePicker.ImagePickerAsset): Picked => ({ uri: a.uri, name: a.fileName ?? '', type: a.mimeType ?? (a.type === 'video' ? 'video/mp4' : 'image/jpeg'), size: a.fileSize });
/** One photo or video from the library, or the camera. The phone's own photo picker needs no permission; the camera does.
 *  An iPhone photo comes as a JPEG: the server takes no HEIC. */
export async function pickMedia(source: 'library' | 'camera', kinds: Array<'images' | 'videos'>): Promise<Picked | { error: string } | null> {
  if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return { error: 'Allow the camera in your phone settings to take a picture.' };
  const r = await (source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync)({ mediaTypes: kinds, quality: 0.9, ...(kinds.includes('videos') ? {} : { preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible }) });
  const a = r.canceled ? null : r.assets[0];
  return a ? asPicked(a) : null;
}
/** Several photos or videos from the library in one pick, in the order they were tapped (a carousel). */
export async function pickMany(kinds: Array<'images' | 'videos'>, most: number): Promise<Picked[]> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: kinds, quality: 0.9, allowsMultipleSelection: true, selectionLimit: most, orderedSelection: true, ...(kinds.includes('videos') ? {} : { preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible }) });
  return r.canceled ? [] : r.assets.map(asPicked);
}
