import * as DocumentPicker from 'expo-document-picker';

// Pick a PDF on the phone and read it as base64 for an upload. The server checks the type from the bytes, so the name means nothing.
export async function b64(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onloadend = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = () => rej(new Error('The file could not be read.'));
    r.readAsDataURL(blob);
  });
}
/** A PDF from the phone's files. */
export async function pickPdf(): Promise<string | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
  const a = r.canceled ? null : r.assets[0];
  return a ? b64(a.uri) : null;
}
