import Link from 'next/link';
import { ActionForm } from '@/components/client';
import { StaffPasskeyAdd, type PasskeyRow } from '@/features/account/Passkey';
import { Head, Table, when } from '@/features/portal/ui';
import { call } from '@/lib/db/repo';
import { requireStaff } from '@/lib/server/session';
import { staffPasskeyRemoveAction } from '@/server/actions/passkeys';

export const metadata = { title: 'My passkeys' };
export default async function Page() {
  const s = await requireStaff('/staff/passkeys');
  const d = await call<{ keys: PasskeyRow[]; fresh: boolean }>('staff_passkeys', { p_sid: s.sid });
  return (<>
    <Head title="My passkeys" purpose="After your password, your finger, face or device PIN can stand in for the code." more="A passkey takes the place of the code of your authenticator app." />
    {d.fresh ? <div className="panel"><StaffPasskeyAdd /></div>
      : <div className="panel stack"><p>To add or remove a passkey, confirm your second step again.</p><p><Link className="btn btn--sm btn--primary" href="/sign-in/second-factor?step_up=1&next=/staff/passkeys">Confirm it is me</Link></p></div>}
    <Table rows={d.keys} rowKey={(k) => k.id} empty="No passkeys yet." cols={[{ label: 'Passkey', cell: (k) => k.name }, { label: 'Added', cell: (k) => when(k.created_at) }, { label: 'Last used', cell: (k) => when(k.last_used_at) || 'Not yet' },
      { label: 'Remove', cell: (k) => (d.fresh ? <ActionForm action={staffPasskeyRemoveAction} submit="Remove" className="inline" small><input type="hidden" name="id" value={k.id} /></ActionForm> : <span className="hint">Confirm it is you first</span>) }]} />
    <p className="hint">Keep your authenticator app and your recovery codes: they still work when a device is lost.</p>
  </>);
}
