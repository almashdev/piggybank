import { Row } from '../../ui/ui';
import { adminApi } from '../../admin-api';
import { label, when, type FieldDef } from '../../admin-form';
import { Act, Form, Page, Section } from './kit';

// Academy setup: pass mark and gate, progress, paths, and each section's lessons and quiz questions, edited here and kept when new content arrives.
interface Q { id: string; sort: number; prompt: string; options: string[]; answer: number; explain: string }
interface D { settings: { pass_bps: number; gate: boolean }; paths: Array<{ code: string; title: string; blurb: string; roles: string[]; sections: string[] }>;
  sections: Array<{ slug: string; title: string; blurb: string; edited: boolean; lessons: Array<{ id: string; sort: number; title: string; scenes_text: string }>; questions: Q[] }>;
  progress: Array<{ staff_id: string; name: string; role: string; total: number; passed: number; attempts: number; last_at: string | null }> }
const save = (p: Record<string, unknown>) => adminApi.post('/admin/academy/save', p);
const qFields = (q?: Q): FieldDef[] => [{ key: 'prompt', label: 'Question', required: true, init: q?.prompt }, { key: 'options', label: 'Options (one per line, 2 to 6)', kind: 'long', required: true, init: q?.options.join('\n') },
  { key: 'answer', label: 'Right option (its number in the list)', kind: 'digits', required: true, init: String(q ? q.answer + 1 : 1) }, { key: 'explain', label: 'Why (shown after a try)', init: q?.explain ?? '' }];
export function AdminAcademy() {
  return <Page load={() => adminApi.post<D>('/admin/academy')} empty={{ title: 'Nothing yet' }} blocks={(d, reload) => [
    { id: 'intro', node: <Section title="Academy setup" hint="The lessons and quizzes come from the repository (docs/academy). An edit here is kept when new content arrives; the section then shows Edited here." /> },
    { id: 'settings', node: <Section title="Pass mark and gate"><Form call={(p) => save({ op: 'settings', ...p })} fields={[{ key: 'pass_pct', label: 'Pass mark (%)', kind: 'digits', required: true, init: String(Math.round(d.settings.pass_bps / 100)) },
      { key: 'gate', label: 'Gate: staff open only the academy and the guide until they pass their path', kind: 'select', options: [['on', 'On'], ['', 'Off']], init: d.settings.gate ? 'on' : '' }]} submit="Save settings" reset={false} onDone={reload} /></Section> },
    { id: 'prog-h', node: <Section title="Progress" /> },
    ...d.progress.map((p) => ({ id: `p-${p.staff_id}`, find: `${p.name} ${p.role}`, node: <Row title={p.name} detail={`${label(p.role)}, passed ${p.passed} of ${p.total}, ${p.attempts} attempts${p.last_at ? `, last try ${when(p.last_at)}` : ''}`} /> })),
    { id: 'path-h', node: <Section title="Paths" /> },
    ...d.paths.map((p) => ({ id: `path-${p.code}`, find: p.title, node: <Row title={p.title} detail={`For ${p.roles.map(label).join(', ')}: ${p.sections.length ? p.sections.map((x) => d.sections.find((s) => s.slug === x)?.title ?? x).join(', ') : 'no sections yet'}`} /> })),
    ...d.sections.flatMap((s) => [
      { id: `s-${s.slug}`, find: s.title, node: <Section title={`${s.title}${s.edited ? ' (Edited here)' : ''}`}><Form call={(p) => save({ op: 'section', slug: s.slug, ...p })} fields={[{ key: 'title', label: 'Title', required: true, init: s.title }, { key: 'blurb', label: 'Blurb', init: s.blurb }]} submit="Save section" reset={false} onDone={reload} /></Section> },
      ...s.lessons.map((l) => ({ id: `l-${l.id}`, find: `${s.title} ${l.title}`, node: <Section title={`Lesson ${l.sort + 1}: ${l.title}`}><Form call={(p) => save({ op: 'lesson', id: l.id, ...p })} fields={[{ key: 'title', label: 'Title', required: true, init: l.title },
        { key: 'scenes', label: 'Scenes (one per block; first line the caption, "- " lines are points, "Say:" is read aloud)', kind: 'long', required: true, init: l.scenes_text }]} submit="Save lesson" reset={false} onDone={reload} /></Section> })),
      ...s.questions.map((q) => ({ id: `q-${q.id}`, find: `${s.title} ${q.prompt}`, node: <Section title={`Question ${q.sort + 1}: ${q.prompt}`}><Form call={(p) => save({ op: 'question', id: q.id, ...p })} fields={qFields(q)} submit="Save question" reset={false} onDone={reload} />
        <Act title="Delete question" call={() => save({ op: 'question_delete', id: q.id })} done="Deleted." confirm="Delete this question?" onDone={reload} /></Section> })),
      { id: `qa-${s.slug}`, node: <Section title={`Add a question to ${s.title}`}><Form call={(p) => save({ op: 'question_add', slug: s.slug, ...p })} fields={qFields()} submit="Add question" onDone={reload} /></Section> }])]} />;
}
