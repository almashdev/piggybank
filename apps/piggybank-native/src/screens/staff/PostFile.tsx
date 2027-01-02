import { useEffect, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { View } from 'react-native';
import { useUploads } from '@almash/kit/uploads';
import { Button, Note, P, success } from '../../ui/ui';
import { space } from '../../ui/theme';
import { pickMany, pickMedia, problemWords, type Problem } from '../../attach';
import { sendFile, uploads, useSaved } from '../../uploads';

/** The one image or video of a post, for the team and for an Admin: sent while the person carries on, with its state here until it arrives. */
export function PostFile({ postId, title, kinds = ['images', 'videos'], camera, mb = 64, more, room = 1, onDone }: { /** added after the first file (a carousel) */ more?: boolean; /** how many more it takes: a carousel's are chosen together */ room?: number; postId: string; title: string; kinds?: Array<'images' | 'videos'>; /** the words of the camera button, when there is one */ camera?: string; mb?: number; onDone: () => void }) {
  useUploads(uploads);
  const group = `social${more ? '-more' : ''}:${postId}`, jobs = uploads.group(group), w = uploads.words, full = jobs.length >= room;
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  useEffect(() => uploads.show(group), [group]);
  useSaved(group, () => { success(); setMsg({ kind: 'ok', text: 'Added. It is checked again before it can be approved.' }); onDone(); });
  const pick = (from: 'library' | 'camera') => async () => {
    setMsg(null);
    const one = !more || from === 'camera';
    const all = await (one ? pickMedia(from, kinds).then((f) => [f]) : pickMany(kinds, room - jobs.length)).catch(() => [{ error: 'The file could not be opened. Try again.' }]);
    // files chosen together stand in the order they were tapped, whichever arrives first
    const together = randomUUID(), bad: Problem[] = [];
    for (const [i, f] of all.entries()) {
      if (!f) continue;
      const no = 'error' in f ? f : await sendFile(f, { group, sender: 'social', args: { id: postId, ...(more ? { more: '1', pick: together, place: String(i) } : {}) }, mb });
      if (no) bad.push(typeof no === 'string' ? { error: no } : no);
    }
    const words = problemWords(bad);
    if (words) setMsg({ kind: 'bad', text: words });
  };
  return (
    <View style={{ gap: space.s }}>
      <Button title={title} kind="quiet" disabled={full} onPress={pick('library')} />
      {camera ? <Button title={camera} kind="quiet" disabled={full} onPress={pick('camera')} /> : null}
      {jobs.map((job, i) => <View key={job.id} style={{ gap: space.s }}>
        {job.state === 'refused' ? <Note kind="bad">{job.error ?? w.refused}</Note> : <P quiet>{`${more ? `${w.photo(i + 1)}: ` : ''}${job.state === 'done' ? w.done : job.state === 'sending' ? `${w.sending}${job.progress ? ` ${job.progress}%` : ''}. You can carry on.` : job.error ? w.retrying : w.waiting}`}</P>}
        {job.state === 'refused' ? <Button title={w.retry} kind="quiet" onPress={() => uploads.retry(job.id)} /> : null}
        <Button title={more ? `Take file ${i + 1} off` : 'Take this file off'} kind="quiet" onPress={() => uploads.remove(job.id)} /></View>)}
      {msg && (msg.kind === 'bad' || !jobs.length) ? <Note kind={msg.kind}>{msg.text}</Note> : null}
    </View>
  );
}
