import { door } from '../../session';
import { when } from '../../staff';
import { useNav } from '../../nav';
import { StaffList } from './kit';

interface C { id: string; email: string | null; status: string; created_at: string; last_sign_in_at: string | null; deletion_requested_at: string | null; is_test: boolean; waiting: number }

export function StaffCardholders() {
  const { push } = useNav();
  return (
    <StaffList title="Cardholders" purpose="People with a cardholder account, their support messages and their requests. Card numbers are never here: they stay at the issuer." topics={['support']}
      load={() => door.read<C[]>('staff', 'cardholders')} empty="No cardholder has signed in yet."
      rows={(rows) => rows.map((c) => ({ id: c.id, title: `${c.waiting > 0 ? 'Waiting: ' : ''}${c.email ?? `Telegram cardholder ${c.id.slice(0, 6)}`}`,
        detail: `${c.status}${c.deletion_requested_at ? ' · deletion requested' : ''}${c.is_test ? ' · test' : ''} · created ${when(c.created_at)}`, trailing: c.last_sign_in_at ? when(c.last_sign_in_at) : 'never', onPress: () => push('StaffCardholdersItem', { id: c.id }) }))} />
  );
}
