import { Share } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { fromBase64, type File64 } from './account';

/** Hand a file from the site (a statement, an evidence file) to the phone's share sheet: save, print, send. */
export async function shareFile(f: File64): Promise<void> {
  if (f.text !== undefined) { await Share.share({ title: f.name, message: f.text }); return; }
  if (!f.data) return;
  const file = new File(Paths.cache, f.name.replace(/[^A-Za-z0-9._-]/g, '_'));
  file.create({ overwrite: true });
  file.write(fromBase64(f.data), {});
  await Sharing.shareAsync(file.uri, { mimeType: f.type, dialogTitle: f.name });
}
