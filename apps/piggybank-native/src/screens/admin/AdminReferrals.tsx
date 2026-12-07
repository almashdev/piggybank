import { useState } from 'react';
import { Share } from 'react-native';
import { Button, Note, P } from '@almash/kit/native-app/ui';
import { adminApi } from '../../admin-api';
import { sums, when, type FieldDef } from '../../admin-form';
import { Act, Form, Page, Section, Status, rd } from './kit';

interface R { id: string; code: string; name: string; email: string | null; rate_pct: string; status: string; clicks: number; leads: number; accounts: number; orders: number; owed: Record<string, string>; paid: Record<string, string>;
  commissions: Array<{ id: number; at: string; base: string; amount: string; token: string; status: string }> }
const add: FieldDef[] = [{ key: 'name', label: 'Name', required: true }, { key: 'code', label: 'Link code (4 to 20 letters or digits)', required: true }, { key: 'email', label: 'Email (optional)', kind: 'email' }, { key: 'rate_pct', label: 'Rate in percent', kind: 'digits', as: 'n', required: true, min: 0, max: 50 }];
const partner = (p: Record<string, unknown>) => adminApi.post<{ link: string }>('/admin/referrals/partner', p);

/** The private page link is shown once; the share sheet passes it on. */
function Link({ link }: { link: string | null }) {
  if (!link) return null;
  return <><Note kind="ok">Saved. Pass this private page link on yourself; it is shown once:</Note><P>{link}</P><Button title="Share the link" onPress={() => Share.share({ message: link })} /></>;
}
function NewLink({ r }: { r: R }) {
  const [link, setLink] = useState<string | null>(null);
  return <><Act title="New private page link" call={() => partner({ id: r.id, code: r.code })} done="Made." confirm="The old link stops working. Make a new one?" onDone={(d) => setLink((d as { link: string }).link)} /><Link link={link} /></>;
}
export function AdminReferrals() {
  const [made, setMade] = useState<string | null>(null);
  return <Page load={() => rd<R[]>('referrals')} empty={{ title: 'No partners yet.' }}
    create={{ title: 'Add a partner', render: (close) => <Form fields={add} call={(p) => partner(p)} submit="Add partner" onDone={(d) => { setMade((d as { link: string }).link); close(); }} /> }}
    blocks={(rows, reload) => [
      { id: 'intro', node: <Section title="Referral partners" hint="People and sites that send visitors through their own link. A partner earns their rate on each paid concierge order of a cardholder they sent. Each partner gets a private page with their numbers; its link is shown once when you add them. Switch the whole programme in Settings, Referrals."><Link link={made} /></Section> },
      ...rows.map((r) => ({ id: r.id, find: `${r.name} ${r.code}`, node: (
        <Section title={r.name} hint={`/r/${r.code}: ${Number(r.rate_pct)}%, ${r.clicks} clicks, ${r.leads} leads, ${r.accounts} accounts, ${r.orders} paid orders, owed ${sums(r.owed)}, paid ${sums(r.paid)}`}>
          <Status s={r.status === 'active' ? 'active' : 'off'} />
          <Form fields={[{ key: 'rate_pct', label: 'Rate in percent', kind: 'digits', as: 'n', init: String(Number(r.rate_pct)), required: true, min: 0, max: 50 }]} name="referral_partner_save" set={{ id: r.id }} submit="Save rate" reset={false} onDone={reload} />
          <Act title={r.status === 'active' ? 'Pause' : 'Open again'} name="referral_partner_save" p={{ id: r.id, status: r.status === 'active' ? 'paused' : 'active' }} onDone={reload} />
          <NewLink r={r} />
          {r.commissions.map((c) => <Section key={c.id} title={`${Number(c.amount)} ${c.token} on ${Number(c.base)} ${c.token}`} hint={when(c.at)}>{c.status === 'owed' ? <Act title="Mark paid" name="referral_commission_paid" p={{ id: c.id }} done="Marked paid." confirm="Mark this commission as paid?" onDone={reload} /> : <Status s="ok" />}</Section>)}
        </Section>) }))]} />;
}
