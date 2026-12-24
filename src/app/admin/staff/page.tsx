import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { Badge, Do, Head, Table, when } from '@/features/portal/ui';
import { getSession, read } from '@/lib/server/session';
import { inviteStaff } from '@/server/actions/portal';

interface S { id: string; name: string; email: string; role: string; status: string; enrolled: boolean; last_seen_at: string | null; engagement: 'employee' | 'contractor'; social_approver: boolean; compliance: boolean; locked: boolean }
const P = '/admin/staff';
export default async function Page() {
  const me = await getSession();
  if (me?.role !== 'super_admin') redirect('/admin');
  const rows = await read<S[]>('super', 'staff');
  return (<>
    <Head title="Team" purpose="Who can sign in. Suspending someone ends their access on their very next click. Only the super admin sees this page." />
    <p className="hint">Works as decides which staff agreement a person signs. Social posts: may approve posts of other people. Compliance: gets the compliance reviews. Press a button to change it.</p>
    <section className="panel"><h2>Invite</h2>
      <ActionForm action={inviteStaff} submit="Invite" className="inline" small>
        <input className="input" name="name" aria-label="Name" placeholder="Name" required maxLength={120} /><input className="input" name="email" type="email" aria-label="Email" placeholder="Email" required />
        <select className="input" name="role" aria-label="Role"><option value="support">Support</option><option value="admin">Admin</option></select>
      </ActionForm></section>
    <Table rows={rows} rowKey={(s) => s.id} empty="" cols={[{ label: 'Name', cell: (s) => s.name }, { label: 'Email', cell: (s) => s.email }, { label: 'Role', cell: (s) => s.role.replace('_', ' ') }, { label: 'Status', cell: (s) => <><Badge s={s.status} />{s.locked && <span className="badge badge--hot">Locked for now</span>}</> },
      { label: 'Second step', cell: (s) => (s.enrolled ? 'Set up' : 'Not yet') }, { label: 'Works as', cell: (s) => <Do tier="super" name="staff_engagement_set" path={P} set={{ id: s.id, engagement: s.engagement === 'employee' ? 'contractor' : 'employee' }} submit={s.engagement === 'employee' ? 'Employee: make contractor' : 'Contractor: make employee'} /> },
      { label: 'May approve', cell: (s) => <span className="row">
        <Do tier="super" name="staff_flags_set" path={P} set={{ id: s.id, social_approver: !s.social_approver }} submit={s.social_approver ? 'Social posts: yes' : 'Social posts: no'} />
        <Do tier="super" name="staff_flags_set" path={P} set={{ id: s.id, compliance: !s.compliance }} submit={s.compliance ? 'Compliance: yes' : 'Compliance: no'} /></span> },
      { label: 'Last seen', cell: (s) => when(s.last_seen_at) },
      { label: '', cell: (s) => (s.id === me.staff_id || s.role === 'super_admin' ? '' : <span className="row">
        {s.status === 'suspended' ? <Do tier="super" name="staff_set_status" path={P} set={{ id: s.id, status: 'active' }} submit="Reactivate" /> : <Do tier="super" name="staff_set_status" path={P} set={{ id: s.id, status: 'suspended' }} submit="Suspend" />}
        <Do tier="super" name="staff_set_role" path={P} set={{ id: s.id, role: s.role === 'admin' ? 'support' : 'admin' }} submit={s.role === 'admin' ? 'Make support' : 'Make admin'} />
        <Do tier="super" name="second_factor_reset" path={P} set={{ id: s.id }} submit="Reset second step" /></span>) }]} />
  </>);
}
