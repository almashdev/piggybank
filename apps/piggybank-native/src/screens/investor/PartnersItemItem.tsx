import { Row } from '@almash/kit/native-app/ui';
import { openApi } from '../../admin-api';
import { sums } from '../../admin-form';
import { Page, Section, Tiles } from '../admin/kit';

// A referral partner's own page, opened with the private link an Admin passed on (code and key; the key is called secret here
// because React keeps the word key for itself). Read only: counts and commission, never a customer's name or address.
interface P { name: string; code: string; rate_pct: string; status: string; clicks: number; clicks_30: number; leads: number; accounts: number; orders: number; owed: Record<string, string>; paid: Record<string, string>; origin: string;
  commissions: Array<{ id: number; at: string; base: string; rate_pct: string; amount: string; token: string; status: string; paid_at: string | null }> }
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
export function PartnersItemItem({ code, secret }: { code: string; secret: string }) {
  return <Page load={() => openApi.post<P>('/partner/page', { code, key: secret })} empty={{ title: 'Nothing yet.' }} blocks={(p) => [
    { id: 'head', node: <Section title={p.name} hint={`Your link: ${p.origin}/r/${p.code}. ${p.status === 'active' ? `You earn ${Number(p.rate_pct)} percent of each paid concierge order of a cardholder who came through your link, on the price after any discount and before tax.` : 'Your link is paused right now. Write to us to open it again.'}`} /> },
    { id: 'tiles', node: <Tiles items={[{ k: `Clicks (${p.clicks_30} in the last 30 days)`, v: p.clicks }, { k: 'People who wrote to us', v: p.leads }, { k: 'Accounts opened', v: p.accounts }, { k: 'Paid orders', v: p.orders }, { k: 'Owed to you', v: sums(p.owed) }, { k: 'Paid to you', v: sums(p.paid) }]} /> },
    { id: 'c-h', node: <Section title="Commission" hint={p.commissions.length === 0 ? 'Nothing yet.' : undefined} /> },
    ...p.commissions.map((c) => ({ id: String(c.id), find: day(c.at), node: <Row title={`${Number(c.amount)} ${c.token}`} detail={`${day(c.at)}, order value ${Number(c.base)} ${c.token}, rate ${Number(c.rate_pct)}%`} trailing={c.status === 'paid' ? `paid ${day(c.paid_at)}` : 'owed'} /> })),
    { id: 'note', node: <Section title="Keep this page link private" hint="Anyone who has it can see these numbers. Ask us for a new link if it was shared by mistake." /> }]} />;
}
