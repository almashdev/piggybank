import { useState } from 'react';
import { Button, P, Sheet } from '../../ui/ui';
import { door } from '../../session';
import { dueDay, label, routeFor, when } from '../../staff';
import { StaffList, Tap, useGo } from './kit';

interface T { id: string; title: string; url: string | null; source: string; due: string | null; created_at: string; done_at: string | null; held: string | null }

// To do: things that need a person. Tap a row for the site's buttons: Done, Tomorrow, and the page the to-do is about.
export function StaffTodos() {
  const [show, setShow] = useState('open');
  const [tick, setTick] = useState(0);
  const [pick, setPick] = useState<T | null>(null);
  const go = useGo();
  const close = () => { setPick(null); setTick((n) => n + 1); };
  return (
    <>
      <StaffList title="To do" purpose="Things that need a person. The site adds them and closes them when the work is done." topics={['todos']} deps={[show, tick]}
        load={() => door.read<T[]>('staff', 'todos', { show })} empty={show === 'open' ? 'Nothing to do. Nice.' : 'Nothing done yet.'}
        filter={{ value: show, options: [['open', 'Open'], ['done', 'Done']], onChange: setShow }}
        add={{ title: 'Add a to-do', name: 'todo_add', submit: 'Add', done: 'Added.', fields: [{ name: 'title', label: 'What needs doing', required: true, max: 200 }, { name: 'due', kind: 'date', label: 'Due date (optional)' }] }}
        rows={(rows) => rows.map((t) => ({ id: t.id, title: t.title, detail: `${label(t.source)}${t.due ? ` · due ${dueDay(t.due)}` : ''} · added ${when(t.created_at)}`, trailing: t.done_at ? when(t.done_at) : undefined, onPress: () => setPick(t) }))} />
      <Sheet open={!!pick} onClose={close} title={pick?.title ?? ''}>
        {pick && !pick.done_at ? <>{pick.held ? <P quiet>{pick.held}</P> : <Tap title="Done" name="todo_done" set={{ id: pick.id }} done="Done." kind="primary" onDone={close} />}<Tap title="Tomorrow" name="todo_snooze" set={{ id: pick.id }} done="Moved to tomorrow." onDone={close} /></> : <P quiet>Done {when(pick?.done_at)}.</P>}
        {pick?.url && routeFor(pick.url) ? <Button title="Open what it is about" kind="quiet" onPress={() => { const u = pick.url; close(); go(u); }} /> : null}
      </Sheet>
    </>
  );
}

