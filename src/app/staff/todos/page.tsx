import { DataList } from '@/features/portal/DataList';
import { isLate, todoOrder, todos, type Todo } from '@/features/portal/lists';
import type { Params } from '@/features/portal/list-query';
import { Do, Head, Tabs } from '@/features/portal/ui';
import { isAdmin, read, requireStaff } from '@/lib/server/session';

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams, show = sp.show === 'done' ? 'done' : 'open', admin = isAdmin(await requireStaff('/staff/todos'));
  // to-dos that lead to an Admin page are for Admins: another person has no way to do them
  const rows = (await read<Todo[]>('staff', 'todos', { show })).filter((t) => admin || !t.url?.startsWith('/admin')).sort(show === 'open' ? todoOrder : (a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''));
  const late = rows.filter(isLate).length, today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
  return (<>
    <Head title="To do" purpose="Things that need a person. The site adds them and closes them when the work is done. Late ones are first, then by due date." topics={['todos']} />
    <Tabs base="/staff/todos" name="show" value={show} options={[['open', 'Open'], ['done', 'Done']]} />
    {late > 0 && <p className="alert">{late === 1 ? '1 to-do is late.' : `${late} to-dos are late.`}</p>}
    {show === 'open' && <div className="panel"><h2>Add a to-do</h2><Do name="todo_add" path="/staff/todos" submit="Add" done="Added." inline={false}><div className="pair"><div><label className="label" htmlFor="td-t">What needs doing</label><input className="input" id="td-t" name="title" required maxLength={200} data-guide="todo-title" /></div><div><label className="label" htmlFor="td-d">Due date (optional)</label><input className="input" id="td-d" name="due" type="date" min={today} /></div></div></Do></div>}
    <DataList def={show === 'open' ? todos : { ...todos, filters: [] }} rows={rows} base="/staff/todos" sp={{ ...sp, show: show === 'open' ? '' : show }} tab={['show']} empty={show === 'open' ? 'Nothing to do. Nice.' : 'Nothing done yet.'} exportable={admin}
      bulk={show === 'open' ? [{ act: 'todo_done', label: 'Mark {n} done' }, { act: 'todo_snooze', label: 'Tomorrow' }] : undefined} />
  </>);
}
