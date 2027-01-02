import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { Badge, Cards, Do, Head, when } from '@/features/portal/ui';
import { ROLE_CHOICES, roleWords, rolesOf } from '@/features/growth/role';
import { getSession, read } from '@/lib/server/session';
import { inviteStaff } from '@/server/actions/portal';

interface S { id: string; name: string; email: string; role: string; roles: string[]; status: string; enrolled: boolean; last_seen_at: string | null; engagement: 'employee' | 'contractor'; social_approver: boolean; compliance: boolean; locked: boolean }
const P = '/admin/staff';
export default async function Page() {
  const me = await getSession();
  if (me?.role !== 'super_admin') redirect('/admin');
  const rows = await read<S[]>('super', 'staff');
  return (<>
    <Head title="Team" purpose="Who can sign in. Only the super admin sees this page." more="Suspending someone ends their access on their very next click. With two roles a person has both menus, both kinds of alerts and one summary for both. The last super admin cannot be removed." />
    <p className="hint">Works as decides which staff agreement a person signs. Compliance gives a person the compliance reviews.</p>
    <section className="panel"><h2>Invite</h2>
      <ActionForm action={inviteStaff} submit="Invite" className="inline" small>
        <label className="fl"><span>Name</span><input className="input" name="name" required maxLength={120} /></label><label className="fl"><span>Email</span><input className="input" name="email" type="email" required /></label>
        <label className="fl"><span>Role</span><select className="input" name="role">{ROLE_CHOICES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </ActionForm></section>
    <Cards id="team">{rows.map((s) => <section className="panel" key={s.id}><h2>{s.name} <Badge status={s.status} />{s.locked && <> <span className="badge badge--hot">Locked for now</span></>}</h2>
      <p className="muted">{s.email} · {roleWords(s)} · second step {s.enrolled ? 'set up' : 'not set up yet'} · {s.last_seen_at ? `last seen ${when(s.last_seen_at)}` : 'never signed in'}</p>
      <div className="acc-controls">
        <Do tier="super" name="staff_engagement_set" path={P} set={{ id: s.id }} submit="Save"><label className="label" htmlFor={`en-${s.id}`}>Works as</label><select className="input" id={`en-${s.id}`} name="engagement" defaultValue={s.engagement}><option value="employee">Employee</option><option value="contractor">Contractor</option></select></Do>
        <Do tier="super" name="staff_flags_set" path={P} set={{ id: s.id }} submit="Save"><label className="label" htmlFor={`so-${s.id}`}>Approves social posts</label><select className="input" id={`so-${s.id}`} name="b:social_approver" defaultValue={String(s.social_approver)}><option value="true">Yes</option><option value="false">No</option></select></Do>
        <Do tier="super" name="staff_flags_set" path={P} set={{ id: s.id }} submit="Save"><label className="label" htmlFor={`co-${s.id}`}>Compliance</label><select className="input" id={`co-${s.id}`} name="b:compliance" defaultValue={String(s.compliance)}><option value="true">Yes</option><option value="false">No</option></select></Do></div>
      {s.id !== me.staff_id && s.role !== 'super_admin' && <div className="acc-controls">
        {s.status === 'suspended' ? <Do tier="super" name="staff_set_status" path={P} set={{ id: s.id, status: 'active' }} submit="Reactivate" /> : <Do tier="super" name="staff_set_status" path={P} set={{ id: s.id, status: 'suspended' }} submit="Suspend" confirm={`${s.name} is signed out everywhere at once.`} />}
        <Do tier="super" name="staff_set_role" path={P} set={{ id: s.id }} submit="Change role" done={`Saved. ${s.name} signs in again with the new role.`} confirm={`${s.name} is signed out everywhere and opens only the pages of the role you chose. An Admin opens every admin page, money included.`}><label className="label" htmlFor={`ro-${s.id}`}>Role</label><select className="input" id={`ro-${s.id}`} name="role" defaultValue={rolesOf(s).join(',')}>{ROLE_CHOICES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Do>
        <Do tier="super" name="second_factor_reset" path={P} set={{ id: s.id }} submit="Reset second step" confirm={`${s.name} sets up the second step again at the next sign-in. Make sure the request really comes from them.`} /></div>}</section>)}</Cards>
  </>);
}
