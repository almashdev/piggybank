import { useState } from 'react';
import { Image, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { Button, Note, Sheet } from '@almash/kit/native-app/ui';
import { space } from '@almash/kit/native-app/theme';
import { staffApi } from './api';

/** A private file (dispute evidence, a social post's image or video): fetched with the team token, shown here when it is a picture, otherwise handed to the share sheet. */
export function FileLink({ kind, id, title }: { kind: 'evidence' | 'social'; id: string; title: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pic, setPic] = useState<string | null>(null);
  const open = async () => {
    setBusy(true); setErr('');
    const r = await staffApi.file(kind, id);
    if (!r.ok) { setBusy(false); setErr(r.error); return; }
    if (r.data.type.startsWith('image/')) setPic(`data:${r.data.type};base64,${r.data.base64}`);
    else {
      const to = `${FileSystem.cacheDirectory}${r.data.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 60)}`;
      await FileSystem.writeAsStringAsync(to, r.data.base64, { encoding: FileSystem.EncodingType.Base64 });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(to, { mimeType: r.data.type, dialogTitle: title }); else setErr('This phone cannot open the file.');
    }
    setBusy(false);
  };
  return (
    <View style={{ gap: space.s }}>
      <Button title={title} kind="quiet" busy={busy} onPress={open} />
      {err ? <Note kind="bad">{err}</Note> : null}
      <Sheet open={!!pic} onClose={() => setPic(null)} title={title}>{pic ? <Image source={{ uri: pic }} accessibilityLabel={title} resizeMode="contain" style={{ width: '100%', height: 320 }} /> : null}</Sheet>
    </View>
  );
}

/** Add or replace a social post's image or video from the photo library; the server checks the type, size and length like the site does. */
export function MediaPicker({ postId, hasFile, onDone }: { postId: string; hasFile: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const pick = async () => {
    setMsg(null);
    const p = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.9, base64: false });
    const a = p.canceled ? null : p.assets[0];
    if (!a) return;
    setBusy(true);
    const b64 = await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64 }).catch(() => '');
    const r = b64 ? await staffApi.media(postId, b64) : null;
    setBusy(false);
    if (!r) return setMsg({ kind: 'bad', text: 'Could not read that file.' });
    if (r.ok) { setMsg({ kind: 'ok', text: r.data.done }); onDone(); } else setMsg({ kind: 'bad', text: r.error });
  };
  const remove = async () => {
    setBusy(true);
    const r = await staffApi.mediaRemove(postId);
    setBusy(false);
    if (r.ok) { setMsg({ kind: 'ok', text: r.data.done }); onDone(); } else setMsg({ kind: 'bad', text: r.error });
  };
  return (
    <View style={{ gap: space.s }}>
      <Button title={hasFile ? 'Replace the file' : 'Add the file'} kind="quiet" busy={busy} onPress={pick} />
      {hasFile ? <Button title="Remove the file" kind="quiet" busy={busy} onPress={remove} /> : null}
      {msg ? <Note kind={msg.kind}>{msg.text}</Note> : null}
    </View>
  );
}
