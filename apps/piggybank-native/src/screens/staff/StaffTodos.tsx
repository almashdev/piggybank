import { stop } from '@almash/kit/time';
import { useState } from 'react';
import { Button, Note, P, Sheet } from '../../ui/ui';
import { door } from '../../session';
import { label, routeFor, when } from '../../staff';
import { dueIs, dueWords, isLate, todoOrder, type Todo } from '../../desk';
import { placeOf } from '../../links';
import { StaffList, Tap, useGo } from './kit';

const DUE: Array<[string, string]> = [['', 'All'], ['late', 'Late'], ['today', 'Today'], ['later', 'Later'], ['none', 'No date']];
const ORDER: Array<[string, string, (a: Todo, b: Todo) => number]> = [['due', 'Late, then due date', todoOrder], ['new', 'Newest first', (a, b) => b.created_at.localeCompare(a.created_at)], ['what', 'By name', (a, b) => a.title.localeCompare(b.title)]];

// To do: things that need a person. Tap a row for the site's buttons: Done, Tomorrow, and the page the to-do is about.
export function StaffTodos({ show: first }: { show?: string }) {
  const [show, setShow] = useState(first === 'done' ? 'done' : 'open');
  const [due, setDue] = useState('');
  const [order, setOrder] = useState('due');
  const [late, setLate] = useState(0);
  const [tick, setTick] = useState(0);
  const [pick, setPick] = useState<Todo | null>(null);
  const go = useGo();
  const close = () => { setPick(null); setTick((n) => n + 1); };
  const by = ORDER.find(([k]) => k === order)![2], open = show === 'open';
  return (
    <>
      <StaffList title="To do" purpose="Things that need a person: late ones first, then by due date. The site adds them and closes them when the work is done." topics={['todos']} deps={[show, tick]}
        load={async () => { const r = await door.read<Todo[]>('staff', 'todos', { show }); if (r.ok) setLate(r.data.filter((t) => isLate(t)).length); return r; }} empty={open ? (due ? 'Nothing here.' : 'Nothing to do. Nice.') : 'Nothing done yet.'}
        filter={{ value: show, options: [['open', 'Open'], ['done', 'Done']], onChange: setShow }}
        more={open ? [{ title: 'Due', value: due, options: DUE, onChange: setDue }, { title: 'Order', value: order, options: ORDER.map(([k, l]) => [k, l] as [string, string]), onChange: setOrder }] : undefined}
        extra={late > 0 ? <Note kind="warn">{late === 1 ? '1 to-do is late.' : `${late} to-dos are late.`}</Note> : null}
        add={{ title: 'Add a to-do', name: 'todo_add', submit: 'Add', done: 'Added.', fields: [{ name: 'title', label: 'What needs doing', required: true, max: 200 }, { name: 'due', kind: 'date', label: 'Due date (optional)' }] }}
        pick={open ? { title: 'Select to-dos', choices: [{ act: 'todo_done', label: 'Mark {n} done' }, { act: 'todo_snooze', label: 'Tomorrow' }] } : undefined}
        rows={(rows) => rows.filter((t) => !open || dueIs(t, due)).sort(open ? by : (a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''))
          .map((t) => ({ id: t.id, title: t.title, detail: [label(t.source), dueWords(t), `added ${when(t.created_at)}`].filter(Boolean).join(' · '), ...(isLate(t) ? { state: 'Late', tone: 'bad' as const } : {}), trailing: t.done_at ? when(t.done_at) : undefined, onPress: () => setPick(t) }))} />
      <Sheet open={!!pick} onClose={close} title={pick?.title ?? ''}>
        {pick && !pick.done_at ? <>{isLate(pick) ? <Note kind="warn">{`Late: ${dueWords(pick)}.`}</Note> : null}{pick.held ? <P quiet>{pick.held}</P> : <Tap title="Done" name="todo_done" set={{ id: pick.id }} done="Done." kind="primary" onDone={close} />}<Tap title="Tomorrow" name="todo_snooze" set={{ id: pick.id }} done="Back tomorrow." onDone={close} /></> : <P quiet>Done {stop(when(pick?.done_at))}</P>}
        {pick?.url && (routeFor(pick.url) ?? placeOf(pick.url)) ? <Button title="Open what it is about" kind="quiet" onPress={() => { const u = pick.url; close(); go(u); }} /> : null}
      </Sheet>
    </>
  );
}
