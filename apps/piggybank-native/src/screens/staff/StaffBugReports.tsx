import { door } from '../../session';
import { SEVERITY, STATUS } from '../../bugs';
import { when } from '../../staff';
import { useNav } from '../../nav';
import { useAuth } from '../../auth';
import { staffApi, type Bug } from './api';
import { StaffList } from './kit';

interface Old { id: string; at: string; path: string | null; what: string; status: 'open' | 'fixed' | 'closed' }
const OLD = { open: 'Open', fixed: 'Fixed', closed: 'Closed' } as const;

// The bug reports: everyone sees the ones they sent, an Admin every one (the database decides). Tap one for its pictures and answer.
export function StaffBugReports() {
  const { push } = useNav();
  const { staff } = useAuth();
  const admin = staff?.role === 'admin' || staff?.role === 'super_admin';
  return (
    <StaffList title="Bug reports" purpose={admin ? 'Everything staff sent with Report a bug, newest first.' : 'The bugs you reported, newest first, and where each one stands.'} topics={['todos']} empty="No bug reports yet."
      load={async () => { const [now, old] = await Promise.all([staffApi.bugReports(), door.read<Old[]>('staff', 'bugs_mine')]); return now.ok ? { ok: true as const, data: { now: now.data.reports, old: old.ok ? old.data ?? [] : [] } } : now; }}
      actions={[{ id: 'report', label: 'Report a bug' }]} onAction={() => push('StaffBug')}
      rows={(d: { now: Bug[]; old: Old[] }) => [
        ...d.now.map((b) => ({ id: b.id, title: `${b.number}: ${b.happened}`, detail: [SEVERITY[b.severity], b.reporter?.name, b.page_path, when(b.created_at)].filter(Boolean).join(' · '), trailing: STATUS[b.status], onPress: () => push('StaffBugReport', { id: b.id }) })),
        ...d.old.map((b) => ({ id: b.id, group: 'Earlier reports', title: b.what, detail: `${b.path ?? ''} · sent ${when(b.at)}`, trailing: OLD[b.status] }))]} />
  );
}
