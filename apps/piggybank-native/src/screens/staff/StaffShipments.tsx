import { door } from '../../session';
import { label, when } from '../../staff';
import { StaffList, useGo } from './kit';

interface S { id: string; holder: string; tier: string; vault_number: number | null; status: string; country: string | null; tracking: string | null; at: string }

// The team's view of physical card orders (the Admin portal moves them along and opens addresses).
export function StaffShipments() {
  const go = useGo();
  return (
    <StaffList title="Physical cards" purpose="Every physical card order and where it is. Admins ship them and open the sealed address; you answer the cardholder's questions." topics={['cases']}
      load={() => door.read<S[]>('staff', 'card_shipments')} empty="No physical card orders yet."
      rows={(rows) => rows.map((r) => ({ id: r.id, title: `${label(r.tier)}${r.vault_number ? ` No. ${String(r.vault_number).padStart(3, '0')}` : ''}${r.country ? ` to ${r.country}` : ''}`, detail: `${label(r.status)}${r.tracking ? ` · ${r.tracking}` : ''}`, trailing: when(r.at), onPress: () => go(`/staff/cardholders/${r.holder}`) }))} />
  );
}
