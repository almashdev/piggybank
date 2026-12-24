import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { Badge, Do, Head, Table, when } from '@/features/portal/ui';
import { getSession, read } from '@/lib/server/session';
import { inviteStaff } from '@/server/actions/portal';

interface S { id: string; name: string; email: string; role: string; status: string; enrolled: boolean; last_seen_at: string | null }
const P = '/admin/staff';
export default async function Page() {
  const me = await getSession();
  if (me?.role !== 'super_admin') redirect('/admin');
  const rows = await read<S[]>('super', 'staff');
  return (<>
    <Head title="Team" purpose="Who can sign in. Suspending someone ends their access on their very next click. Only the super admin sees this page." />
    <section className="panel"><h2>Invite</h2>
      <ActionForm action={inviteStaff} submit="Invite" className="inline" small>
        <input className="input" name="name" aria-label="Name" placeholder="Name" required maxLength={120} /><input className="input" name="email" type="email" aria-label="Email" placeholder="Email" required />
        <select className="input" name="role" aria-label="Role"><option value="support">Support</option><option value="admin">Admin</option></select>
      </ActionForm></section>
    <Table rows={rows} rowKey={(s) => s.id} empty="" cols={[{ label: 'Name', cell: (s) => s.name }, { label: 'Email', cell: (s) => s.email }, { label: 'Role', cell: (s) => s.role.replace('_', ' ') }, { label: 'Status', cell: (s) => <Badge s={s.status} /> },
      { label: 'Second step', cell: (s) => (s.enrolled ? 'Set up' : 'Not yet') }, { label: 'Last seen', cell: (s) => when(s.last_seen_at) },
      { label: '', cell: (s) => (s.id === me.staff_id || s.role === 'super_admin' ? '' : <span className="row">
        {s.status === 'suspended' ? <Do tier="super" name="staff_set_status" path={P} set={{ id: s.id, status: 'active' }} submit="Reactivate" /> : <Do tier="super" name="staff_set_status" path={P} set={{ id: s.id, status: 'suspended' }} submit="Suspend" confirm={`${s.name} is signed out everywhere at once.`} />}
        <Do tier="super" name="staff_set_role" path={P} set={{ id: s.id, role: s.role === 'admin' ? 'support' : 'admin' }} submit={s.role === 'admin' ? 'Make support' : 'Make admin'} confirm={s.role === 'admin' ? `${s.name} loses every admin page.` : `${s.name} can open every admin page, money included.`} />
        <Do tier="super" name="second_factor_reset" path={P} set={{ id: s.id }} submit="Reset second step" confirm={`${s.name} sets up the second step again at the next sign-in. Make sure the request really comes from them.`} /></span>) }]} />
  </>);
}
