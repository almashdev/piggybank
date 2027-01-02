import { useState } from 'react';
import { Share } from 'react-native';
import { Badge, Button, Note, P, Screen } from '../../ui/ui';
import { adminApi } from '../../admin-api';
import { when, type FieldDef } from '../../admin-form';
import { useAuth } from '../../auth';
import { ROLE_CHOICES, roleWords, rolesOf } from '../../growthRole';
import { Act, Fold, Form, Page, Section, Status, rd } from './kit';

interface S { id: string; name: string; email: string; role: string; roles?: string[]; status: string; enrolled: boolean; last_seen_at: string | null; engagement: 'employee' | 'contractor'; social_approver: boolean; compliance: boolean; locked: boolean }
const YES: Array<[string, string]> = [['true', 'Yes'], ['false', 'No']];
const invite: FieldDef[] = [{ key: 'name', label: 'Name', required: true }, { key: 'email', label: 'Email', kind: 'email', required: true }, { key: 'role', label: 'Role', kind: 'select', options: ROLE_CHOICES, init: 'support' }];
// Team (super admin only): who can sign in. Suspending someone ends their access on their very next click.
export function AdminStaff() {
  const { staff } = useAuth();
  const [secret, setSecret] = useState<string | null>(null);
  if (staff?.role !== 'super_admin') return <Screen><Section title="Team" hint="Only the super admin sees this page." /></Screen>;
  return <Page load={() => rd<S[]>('staff', {}, 'super')} empty={{ title: 'No team members yet' }}
    create={{ title: 'Invite', render: (close) => <Form fields={invite} call={(p) => adminApi.post<{ secret: string }>('/admin/staff/invite', p)} submit="Invite" onDone={(d) => { setSecret((d as { secret: string }).secret); close(); }} /> }}
    blocks={(rows, reload) => [
      { id: 'intro', node: <Section title="Team" hint="Who can sign in. Only the super admin sees this page. Suspending someone ends their access on their very next click. Works as decides which staff agreement a person signs. Compliance gives a person the compliance reviews. With two roles a person has both menus, both kinds of alerts and one summary for both. The last super admin cannot be removed.">
        {secret ? <><Note kind="ok">Invited. Pass this first password on yourself; it is shown once.</Note><P>{secret}</P><Button title="Share the password" onPress={() => Share.share({ message: secret })} /></> : null}</Section> },
      ...rows.map((s) => ({ id: s.id, find: `${s.name} ${s.email} ${s.role}`, node: (
        <Section title={s.name} hint={`${s.email}, ${roleWords(s)}, second step ${s.enrolled ? 'set up' : 'not set up yet'}, ${s.last_seen_at ? `last seen ${when(s.last_seen_at)}` : 'never signed in'}`}>
          <Status s={s.status} />{s.locked ? <Badge kind="warn">Locked for now</Badge> : null}
          <Fold title="Works as, approvals and compliance">{() => <>
            <Form fields={[{ key: 'engagement', label: 'Works as', kind: 'select', options: [['employee', 'Employee'], ['contractor', 'Contractor']], init: s.engagement }]} tier="super" name="staff_engagement_set" set={{ id: s.id }} submit="Save" reset={false} onDone={reload} />
            <Form fields={[{ key: 'social_approver', label: 'Approves social posts', kind: 'select', as: 'b', options: YES, init: String(s.social_approver) }, { key: 'compliance', label: 'Compliance', kind: 'select', as: 'b', options: YES, init: String(s.compliance) }]} tier="super" name="staff_flags_set" set={{ id: s.id }} submit="Save" reset={false} onDone={reload} /></>}</Fold>
          {s.id === staff.staff_id || s.role === 'super_admin' ? null : <>
            {s.status === 'suspended' ? <Act title="Reactivate" tier="super" name="staff_set_status" p={{ id: s.id, status: 'active' }} onDone={reload} /> : <Act title="Suspend" tier="super" name="staff_set_status" p={{ id: s.id, status: 'suspended' }} confirm={`${s.name} is signed out everywhere at once.`} onDone={reload} />}
            <Fold title="Change the role">{() => <Form fields={[{ key: 'role', label: 'Role', kind: 'select', options: ROLE_CHOICES, init: rolesOf(s).join(',') }]} tier="super" name="staff_set_role" set={{ id: s.id }} submit="Save role" reset={false}
              confirm={`${s.name} is signed out everywhere and opens only the pages of the role you chose. An Admin opens every admin page, money included.`} onDone={reload} />}</Fold>
            <Act title="Reset second step" tier="super" name="second_factor_reset" p={{ id: s.id }} confirm={`${s.name} sets up the second step again at the next sign-in. Make sure the request really comes from them.`} onDone={reload} /></>}
        </Section>) }))]} />;
}
