import { Cards, Head } from '@/features/portal/ui';
import { CheckCard, type CheckRow } from '@/features/portal/DataChecks';
import { read } from '@/lib/server/session';

const P = '/staff/data-checks';
export default async function Page() {
  const d = await read<{ cardholders: CheckRow[]; businesses: CheckRow[] }>('staff', 'data_checks');
  return (<>
    <Head title="Data checks" purpose="Details that are missing or need a look." more="Must fix ones stop the account. The others are warnings: put one off, mark it correct with the reason, or remind the person what to fix (once a day)." topics={['support']} />
    <h2>Cardholders</h2>
    {d.cardholders.length ? <Cards id="check-cardholders">{d.cardholders.map((r) => <div key={r.id}>{CheckCard({ row: r, subject: 'cardholder', path: P })}</div>)}</Cards> : <p className="muted">Every active cardholder checks out.</p>}
    <h2>Partner businesses</h2>
    {d.businesses.length ? <Cards id="check-businesses">{d.businesses.map((r) => <div key={r.id}>{CheckCard({ row: r, subject: 'business', path: P })}</div>)}</Cards> : <p className="muted">Every partner business checks out.</p>}
  </>);
}
