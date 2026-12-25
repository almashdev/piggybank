import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { fromBase64, type File64 } from './account';

// Files from the site (a statement, an evidence file) go to the phone's share sheet as real files: save, print, send. The
// copy sits in the app's own cache only until the next one, or until sign-out.
const dir = () => new Directory(Paths.cache, 'share');
export function clearShared(): void { try { const d = dir(); if (d.exists) d.delete(); } catch { /* nothing shared yet */ } }
export async function shareFile(f: File64): Promise<string | null> {
  try {
    clearShared();
    const d = dir(); d.create({ intermediates: true });
    const file = new File(d, f.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80));
    file.create();
    if (f.text !== undefined) file.writeSync(f.text); else if (f.data) file.writeSync(fromBase64(f.data)); else return 'That file is empty.';
    if (!(await Sharing.isAvailableAsync())) return 'This phone cannot open the file.';
    await Sharing.shareAsync(file.uri, { mimeType: f.type, dialogTitle: f.name });
    return null;
  } catch { return 'The file could not be opened. Try again.'; }
}
/** Text the app made itself (a CSV of a report), as a file. */
export const shareTextFile = (text: string, name: string, type = 'text/csv') => shareFile({ name, type, text });
