import { useState } from 'react';
import { Image, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Button, Note, Sheet } from '../../ui/ui';
import { space } from '../../ui/theme';
import type { Answer } from '@almash/kit/native-app/api-core';
import { staffApi, type StaffFile } from './api';
import { PostFile } from './PostFile';
import { uploads } from '../../uploads';

/** A private file (dispute evidence, a social post's image or video, what a person sent us): fetched with the team token, shown here when it is a picture, otherwise handed to the share sheet. */
export function FileLink({ title, ...from }: { title: string } & ({ kind: StaffFile; id: string } | { /** a file with a call of its own (an Admin's bill or signed PDF) */ load: () => Promise<Answer<{ type: string; name: string; base64: string }>> })) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pic, setPic] = useState<string | null>(null);
  const open = async () => {
    setBusy(true); setErr('');
    const r = await ('load' in from ? from.load() : staffApi.file(from.kind, from.id));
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

/** The other files of a post (a carousel): each one to look at or take off, and one more to add, as on the website. */
export function MoreFiles({ postId, title, files, open, camera, mb, onDone }: { postId: string; title: string; files: Array<{ id: string; type: 'image' | 'video' }>; /** still to be published */ open: boolean; camera?: string; mb?: number; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const drop = async (id: string) => { setBusy(true); const r = await staffApi.mediaDrop(id); setBusy(false); setErr(r.ok ? '' : r.error); if (r.ok) onDone(); };
  return (
    <View style={{ gap: space.s }}>
      {files.map((f, i) => <View key={f.id} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        <FileLink kind="more" id={f.id} title={`${f.type === 'video' ? 'Video' : 'File'} ${i + 2} of ${files.length + 1}`} />
        {open ? <Button title={`Remove file ${i + 2}`} kind="quiet" busy={busy} confirm={{ title: `Remove file ${i + 2}?`, body: `It comes off ${title}.`, yes: 'Remove' }} onPress={() => drop(f.id)} /> : null}
      </View>)}
      {open && files.length < 9 ? <PostFile more room={9 - files.length} postId={postId} title={`Add more files (a carousel, ${files.length + 1} now)`} camera={camera} mb={mb} onDone={onDone} /> : null}
      {err ? <Note kind="bad">{err}</Note> : null}
    </View>
  );
}

/** Add or replace a social post's image or video from the photo library, sent while the person carries on; the server checks the type, size and length like the site does. */
export function MediaPicker({ postId, hasFile, onDone }: { postId: string; hasFile: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const remove = async () => {
    setBusy(true);
    uploads.clear(`social:${postId}`);   // a file still on its way does not come back after it was removed
    const r = await staffApi.mediaRemove(postId);
    setBusy(false);
    if (r.ok) { setMsg({ kind: 'ok', text: r.data.done }); onDone(); } else setMsg({ kind: 'bad', text: r.error });
  };
  return (
    <View style={{ gap: space.s }}>
      <PostFile postId={postId} title={hasFile ? 'Replace the file' : 'Add the file'} onDone={onDone} />
      {hasFile ? <Button title="Remove the file" kind="quiet" busy={busy} onPress={remove} /> : null}
      {msg ? <Note kind={msg.kind}>{msg.text}</Note> : null}
    </View>
  );
}
