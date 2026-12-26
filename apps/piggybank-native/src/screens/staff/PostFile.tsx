import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useUploads } from '@almash/kit/uploads';
import { Button, Note, P, success } from '../../ui/ui';
import { space } from '../../ui/theme';
import { pickMedia } from '../../attach';
import { sendFile, uploads, useSaved } from '../../uploads';

/** The one image or video of a post, for the team and for an Admin: sent while the person carries on, with its state here until it arrives. */
export function PostFile({ postId, title, kinds = ['images', 'videos'], camera, mb = 64, more, onDone }: { /** added after the first file (a carousel) */ more?: boolean; postId: string; title: string; kinds?: Array<'images' | 'videos'>; /** the words of the camera button, when there is one */ camera?: string; mb?: number; onDone: () => void }) {
  useUploads(uploads);
  const group = `social${more ? '-more' : ''}:${postId}`, job = uploads.group(group)[0], w = uploads.words;
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  useEffect(() => uploads.show(group), [group]);
  useSaved(group, () => { success(); setMsg({ kind: 'ok', text: 'Added. It is checked again before it can be approved.' }); onDone(); });
  const pick = (from: 'library' | 'camera') => async () => {
    setMsg(null);
    const f = await pickMedia(from, kinds), bad = !f ? null : 'error' in f ? f.error : await sendFile(f, { group, sender: 'social', args: { id: postId, ...(more ? { more: '1' } : {}) }, mb });
    if (bad) setMsg({ kind: 'bad', text: bad });
  };
  return (
    <View style={{ gap: space.s }}>
      <Button title={title} kind="quiet" disabled={!!job} onPress={pick('library')} />
      {camera ? <Button title={camera} kind="quiet" disabled={!!job} onPress={pick('camera')} /> : null}
      {job ? <>
        {job.state === 'refused' ? <Note kind="bad">{job.error ?? w.refused}</Note> : <P quiet>{job.state === 'sending' ? `${w.sending}${job.progress ? ` ${job.progress}%` : ''}. You can carry on.` : job.error ? w.retrying : w.waiting}</P>}
        {job.state === 'refused' ? <Button title={w.retry} kind="quiet" onPress={() => uploads.retry(job.id)} /> : null}
        <Button title="Take this file off" kind="quiet" onPress={() => uploads.remove(job.id)} /></> : null}
      {msg && !job ? <Note kind={msg.kind}>{msg.text}</Note> : null}
    </View>
  );
}
