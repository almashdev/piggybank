import Link from 'next/link';
import { Do, Head, Table, Tabs, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface T { id: string; title: string; url: string | null; source: string; due: string | null; created_at: string; done_at: string | null; held: string | null }
export default async function Page({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const show = (await searchParams).show ?? 'open';
  const rows = await read<T[]>('staff', 'todos', { show });
  return (<>
    <Head title="To do" purpose="Things that need a person. The site adds them and closes them when the work is done." topics={['todos']} />
    <Tabs base="/staff/todos" name="show" value={show} options={[['open', 'Open'], ['done', 'Done']]} />
    <div className="panel"><h2>Add a to-do</h2><Do name="todo_add" path="/staff/todos" submit="Add"><input className="input" name="title" aria-label="What needs doing" required maxLength={200} /><input className="input" name="due" type="date" aria-label="Due date" /></Do></div>
    <Table rows={rows} rowKey={(t) => t.id} empty={show === 'open' ? 'Nothing to do. Nice.' : 'Nothing done yet.'} cols={[
      { label: 'What', cell: (t) => (t.url ? <Link href={t.url}>{t.title}</Link> : t.title) }, { label: 'From', cell: (t) => t.source }, { label: 'Due', cell: (t) => t.due ?? '' }, { label: 'Added', cell: (t) => when(t.created_at) },
      { label: '', cell: (t) => (t.done_at ? when(t.done_at) : <span className="row">{t.held ? <span className="hint">{t.held}</span> : <Do name="todo_done" path="/staff/todos" set={{ id: t.id }} submit="Done" />}<Do name="todo_snooze" path="/staff/todos" set={{ id: t.id }} submit="Tomorrow" /></span>) }
    ]} />
  </>);
}
