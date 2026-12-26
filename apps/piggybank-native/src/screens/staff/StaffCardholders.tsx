import { useState } from 'react';
import { door } from '../../session';
import { label, usd, when } from '../../staff';
import { holderName } from '../../desk';
import { useNav } from '../../nav';
import { StaffList } from './kit';

interface C { id: string; email: string | null; telegram: string | null; tier: string; balance_cents: number; restricted: boolean; status: string; created_at: string; last_sign_in_at: string | null; deletion_requested_at: string | null; erased_at?: string | null; is_test: boolean; waiting: number }
const leaving = (c: C) => !!c.deletion_requested_at && !c.erased_at;
const NEEDS: Array<[string, string, (c: C) => boolean]> = [['', 'Everyone', () => true], ['message', 'Message waiting', (c) => c.waiting > 0], ['restricted', 'Account restricted', (c) => c.restricted], ['deletion', 'Deletion requested', leaving]];
const ORDER: Array<[string, string, (a: C, b: C) => number]> = [['joined', 'Newest first', (a, b) => b.created_at.localeCompare(a.created_at)], ['balance', 'Highest balance', (a, b) => b.balance_cents - a.balance_cents],
  ['seen', 'Last sign-in', (a, b) => (b.last_sign_in_at ?? '').localeCompare(a.last_sign_in_at ?? '')], ['name', 'By name', (a, b) => holderName(a).localeCompare(holderName(b))]];
const words = (xs: ReadonlyArray<readonly [string, string, unknown]>) => xs.map(([k, l]) => [k, l] as [string, string]);

export function StaffCardholders() {
  const { push } = useNav();
  const [needs, setNeeds] = useState('');
  const [tier, setTier] = useState('');
  const [state, setState] = useState('');
  const [order, setOrder] = useState('joined');
  return (
    <StaffList title="Cardholders" purpose="Open a person for their balance, cards, cases and messages. Card numbers are never here: they stay at the issuer." topics={['support']}
      load={() => door.read<C[]>('staff', 'cardholders')} empty={needs || tier || state ? 'Nobody here.' : 'No cardholder has signed in yet.'}
      more={[{ title: 'Needs us', value: needs, options: words(NEEDS), onChange: setNeeds }, { title: 'Tier', value: tier, options: [['', 'Every tier'], ['piglet', 'Piglet'], ['truffle', 'Truffle'], ['vault', 'Vault']], onChange: setTier },
        { title: 'Status', value: state, options: [['', 'All'], ['active', 'Active'], ['closed', 'Closed']], onChange: setState }, { title: 'Order', value: order, options: words(ORDER), onChange: setOrder }]}
      rows={(rows) => rows.filter((c) => NEEDS.find(([k]) => k === needs)![2](c) && (!tier || c.tier === tier) && (!state || c.status === state)).sort(ORDER.find(([k]) => k === order)![2]).map((c) => {
        const need = [c.waiting > 0 ? 'message waiting' : '', c.restricted ? 'account restricted' : '', leaving(c) ? 'deletion requested' : ''].filter(Boolean).join(', ');
        return { id: c.id, title: holderName(c), trailing: usd(c.balance_cents), detail: [need ? `Needs us: ${need}` : '', `${label(c.tier)} · ${c.erased_at ? 'deleted' : c.status}${c.is_test ? ' (test)' : ''} · joined ${when(c.created_at)} · last sign-in ${when(c.last_sign_in_at) || 'never'}`].filter(Boolean).join('\n'),
          onPress: () => push('StaffCardholdersItem', { id: c.id }) };
      })} />
  );
}
