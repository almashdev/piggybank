import { useState } from 'react';
import { Share } from 'react-native';
import { Button, Note, P, Screen } from '../../ui/ui';
import { adminApi } from '../../admin-api';
import { when, type FieldDef } from '../../admin-form';
import { useAuth } from '../../auth';
import { Act, Form, Page, Section, Status, rd } from './kit';

interface S { id: string; name: string; email: string; role: string; status: string; enrolled: boolean; last_seen_at: string | null }
const invite: FieldDef[] = [{ key: 'name', label: 'Name', required: true }, { key: 'email', label: 'Email', kind: 'email', required: true }, { key: 'role', label: 'Role', kind: 'select', options: [['support', 'Support'], ['growth', 'Growth'], ['admin', 'Admin']], init: 'support' }];
// Team (super admin only): who can sign in. Suspending someone ends their access on their very next click.
export function AdminStaff() {
  const { staff } = useAuth();
  const [secret, setSecret] = useState<string | null>(null);
  if (staff?.role !== 'super_admin') return <Screen><Section title="Team" hint="Only the super admin sees this page." /></Screen>;
  return <Page load={() => rd<S[]>('staff', {}, 'super')} empty={{ title: 'No team members yet' }}
    create={{ title: 'Invite', render: (close) => <Form fields={invite} call={(p) => adminApi.post<{ secret: string }>('/admin/staff/invite', p)} submit="Invite" onDone={(d) => { setSecret((d as { secret: string }).secret); close(); }} /> }}
    blocks={(rows, reload) => [
      { id: 'intro', node: <Section title="Team" hint="Who can sign in. Suspending someone ends their access on their very next click. Only the super admin sees this page.">
        {secret ? <><Note kind="ok">Invited. Pass this first password on yourself; it is shown once.</Note><P>{secret}</P><Button title="Share the password" onPress={() => Share.share({ message: secret })} /></> : null}</Section> },
      ...rows.map((s) => ({ id: s.id, find: `${s.name} ${s.email} ${s.role}`, node: (
        <Section title={s.name} hint={`${s.email}, ${s.role.replace('_', ' ')}, second step ${s.enrolled ? 'set up' : 'not yet'}, last seen ${when(s.last_seen_at) || 'never'}`}>
          <Status s={s.status} />
          {s.id === staff.staff_id || s.role === 'super_admin' ? null : <>
            {s.status === 'suspended' ? <Act title="Reactivate" tier="super" name="staff_set_status" p={{ id: s.id, status: 'active' }} onDone={reload} /> : <Act title="Suspend" tier="super" name="staff_set_status" p={{ id: s.id, status: 'suspended' }} confirm={`Suspend ${s.name}?`} onDone={reload} />}
            <Act title={s.role === 'admin' ? 'Make support' : 'Make admin'} tier="super" name="staff_set_role" p={{ id: s.id, role: s.role === 'admin' ? 'support' : 'admin' }} confirm={`Change the role of ${s.name}?`} onDone={reload} />
            {s.role === 'growth' ? null : <Act title="Make growth" tier="super" name="staff_set_role" p={{ id: s.id, role: 'growth' }} confirm={`${s.name} opens only the growth desk, social and visitors.`} onDone={reload} />}
            <Act title="Reset second step" tier="super" name="second_factor_reset" p={{ id: s.id }} confirm={`Reset the second step of ${s.name}?`} onDone={reload} /></>}
        </Section>) }))]} />;
}
