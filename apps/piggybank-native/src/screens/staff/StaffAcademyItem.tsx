import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, H1, H2, Note, P, success } from '@almash/kit/native-app/ui';
import { space } from '@almash/kit/native-app/theme';
import { staffApi, type Study } from './api';
import { Choice, Page } from './kit';
import { SceneView } from './learn';

const pct = (bps: number | null | undefined) => (bps == null ? '' : `${Math.round(bps / 100)}%`);

// One academy section: its lessons (mark each as read), then the quiz. A refusal or a result shows in words.
export function StaffAcademyItem({ slug }: { slug: string }) {
  return (
    <Page<Study> load={() => staffApi.section(slug)} empty={{ title: 'That section was not found.' }}>
      {(s, reload) => <Section s={s} reload={reload} />}
    </Page>
  );
}

function Section({ s, reload }: { s: Study; reload: () => void }) {
  const [answers, setAnswers] = useState<string[]>(() => s.questions.map(() => ''));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async () => {
    if (answers.some((a) => a === '')) return setErr('Answer every question, then send your answers.');
    setBusy(true); setErr('');
    const r = await staffApi.attempt(s.slug, answers.map(Number));
    setBusy(false);
    if (r.ok) { success(); setAnswers(s.questions.map(() => '')); reload(); } else setErr(r.error);
  };
  const seen = async (lesson: string) => { const r = await staffApi.seen(lesson); if (r.ok) reload(); else setErr(r.error); };
  const last = s.last;
  return (<>
    <H1>{`${s.title}: ${s.status}`}</H1>
    {s.blurb ? <P quiet>{s.blurb}</P> : null}
    {err ? <Note kind="bad">{err}</Note> : null}
    {s.lessons.map((l, i) => (
      <Card key={l.id}>
        <H2>{`Lesson ${i + 1}: ${l.title}${l.seen ? ' (read)' : ''}`}</H2>
        <View style={{ gap: space.l }}>{l.scenes.map((sc, j) => <SceneView key={j} s={sc} />)}</View>
        {l.seen ? null : <Button title="Mark as read" kind="quiet" onPress={() => seen(l.id)} />}
      </Card>
    ))}
    <Card>
      <H2>Quiz</H2>
      {last ? <Note kind={last.passed ? 'ok' : 'bad'}>{`Your last try: ${last.correct} of ${last.total} right (${pct(last.score_bps)}). ${last.passed ? 'Passed.' : `The pass mark is ${pct(s.pass_bps)}: read the lessons again and retake the quiz.`}`}</Note> : <P quiet>{`Answer every question. The pass mark is ${pct(s.pass_bps)}.`}</P>}
      {s.questions.length === 0 ? <P quiet>This section has no quiz yet.</P> : <>
        {s.questions.map((q, i) => {
          const r = last?.results?.[i];
          return (<View key={q.id} style={{ gap: space.xs }}>
            <Choice label={`${i + 1}. ${q.prompt}`} value={answers[i] ?? ''} options={q.options.map((o, k) => [String(k), o] as [string, string])} onChange={(v) => setAnswers((a) => a.map((x, j) => (j === i ? v : x)))} />
            {r ? <P quiet>{`${r.right ? 'Right last time.' : 'Wrong last time.'}${r.explain ? ` ${r.explain}` : ''}`}</P> : null}
          </View>);
        })}
        <Button title="Send my answers" busy={busy} onPress={send} />
      </>}
    </Card>
  </>);
}
