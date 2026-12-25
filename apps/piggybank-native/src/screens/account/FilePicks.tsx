import { useState } from 'react';
import { View } from 'react-native';
import { useUploads } from '@almash/kit/uploads';
import { MultiPhoto } from '@almash/kit/native-app/upload-parts';
import { Button, Field, Note, success } from '../../ui/ui';
import { space } from '../../ui/theme';
import { pickFile } from '../../attach';
import { sendFile, uploads, useSaved } from '../../uploads';

/** Photos, several from one pick, or a PDF, for a dispute or for support: sent while the person carries on. They can show card
 *  details, so the app keeps no copy. */
export function FilePicks({ to, id, title, hint, ask, askMax, max, already = 0, mb, done, reload }: { to: 'evidence' | 'support'; id: string; title: string; hint: string; ask: string; askMax: number; max: number; already?: number; mb: number; done: string; reload: () => Promise<void> }) {
  const [words, setWords] = useState(''), [err, setErr] = useState<string | null>(null), [saved, setSaved] = useState(false);
  useUploads(uploads);
  const group = `${to}:${id}`, args: Record<string, string> = to === 'evidence' ? { id, label: words.trim() } : { body: words.trim() };
  useSaved(group, () => { success(); setSaved(true); void reload(); });
  const full = uploads.group(group).length + already >= max;
  const pdf = async () => {
    setSaved(false);
    const f = await pickFile(mb);
    if (f) setErr('error' in f ? f.error : await sendFile(f, { group, sender: to, args, mb, keep: false }));
  };
  return (
    <View style={{ gap: space.s }}>
      <Field label={ask} value={words} onChangeText={setWords} maxLength={askMax} />
      <MultiPhoto box={uploads} group={group} sender={to} args={args} label={title} hint={hint} max={max} already={already} maxMb={mb} keep={false} alone />
      <Button title="Choose a PDF" kind="quiet" disabled={full} onPress={pdf} />
      {err ? <Note kind="bad">{err}</Note> : saved && !uploads.group(group).length ? <Note kind="ok">{done}</Note> : null}
    </View>
  );
}
