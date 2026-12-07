import { door } from '../../session';
import { when } from '../../staff';
import { StaffList } from './kit';

interface B { id: string; at: string; path: string | null; what: string; status: 'open' | 'fixed' | 'closed' }
const STATUS = { open: 'Open', fixed: 'Fixed', closed: 'Closed' } as const;

// The reports you sent and whether an admin has fixed each one. New opens the report form.
export function StaffBugReports() {
  return (
    <StaffList title="My bug reports" purpose="The reports you sent and whether an admin has fixed each one." topics={['todos']} load={() => door.read<B[]>('staff', 'bugs_mine')} empty="You have not reported anything."
      add={{ title: 'Report a new bug', name: 'bug_report', submit: 'Send report', done: 'Thanks. An admin has it.', fields: [{ name: 'path', label: 'Page address (optional)', max: 300 }, { name: 'what', label: 'What happened', kind: 'long', required: true, min: 3, max: 2000 }] }}
      rows={(rows) => rows.map((b) => ({ id: b.id, title: b.what, detail: `${b.path ?? ''} · sent ${when(b.at)}`, trailing: STATUS[b.status] }))} />
  );
}
