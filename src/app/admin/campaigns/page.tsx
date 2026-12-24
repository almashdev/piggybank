import { Badge, Do, Head, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface C { id: string; name: string; subject: string; heading: string; body: string; button_label: string | null; button_path: string | null; audience: string; promo_code: string | null; status: string; created_at: string; started_at: string | null; finished_at: string | null; queued: number }
interface D { audience: { all: number; cardholders: number }; campaigns: C[] }
const P = '/admin/campaigns';
function Fields({ c }: { c?: C }) {
  const k = c?.id ?? 'new';
  return (<>
    <div className="field"><label className="label" htmlFor={`cn-${k}`}>Name (only the team sees it)</label><input className="input" id={`cn-${k}`} name="name" defaultValue={c?.name} required maxLength={80} /></div>
    <div className="field"><label className="label" htmlFor={`cs-${k}`}>Subject line</label><input className="input" id={`cs-${k}`} name="subject" defaultValue={c?.subject} required minLength={5} maxLength={90} /></div>
    <div className="field"><label className="label" htmlFor={`ch-${k}`}>Heading</label><input className="input" id={`ch-${k}`} name="heading" defaultValue={c?.heading} required minLength={3} maxLength={120} /></div>
    <div className="field"><label className="label" htmlFor={`cb-${k}`}>Text (an empty line starts a new paragraph)</label><textarea className="input" id={`cb-${k}`} name="body" defaultValue={c?.body} required minLength={20} maxLength={4000} rows={6} /></div>
    <div className="row"><input className="input" name="button_label" aria-label="Button text (optional)" placeholder="Button text" defaultValue={c?.button_label ?? ''} maxLength={40} /><input className="input" name="button_path" aria-label="Button page, like /fees (optional)" placeholder="/fees" defaultValue={c?.button_path ?? ''} pattern="/[^ ]*" />
      <input className="input" name="promo_code" aria-label="Promo code to show (optional)" placeholder="Promo code" defaultValue={c?.promo_code ?? ''} maxLength={20} />
      <select className="input" name="audience" aria-label="Who gets it" defaultValue={c?.audience ?? 'all'}><option value="all">Everyone who agreed to news</option><option value="cardholders">Only those with an account</option></select></div>
  </>);
}
export default async function Page() {
  const d = await read<D>('admin', 'campaigns');
  return (<>
    <Head title="Campaigns" purpose="News by email to people who ticked the news box on a form. Anyone who unsubscribed, bounced or complained is left out, each address gets a campaign once, and every email carries an unsubscribe link. The daily ceiling is in Settings, Usage." />
    <p>{`Who can be reached today: ${d.audience.all} people agreed to news, ${d.audience.cardholders} of them have an account.`}</p>
    <section className="panel"><h2>New campaign</h2><Do tier="admin" name="campaign_save" path={P} submit="Save draft" done="Draft saved." inline={false}><Fields /></Do></section>
    {d.campaigns.map((c) => <section className="panel" key={c.id}><h2>{c.name} <Badge s={c.status === 'sent' ? 'ok' : c.status === 'sending' ? 'new' : c.status === 'cancelled' ? 'off' : 'pending'} /></h2>
      {c.status === 'draft' ? <>
        <Do tier="admin" name="campaign_save" path={P} set={{ id: c.id }} submit="Save draft" done="Draft saved." inline={false}><Fields c={c} /></Do>
        <div className="row"><Do tier="admin" name="campaign_set" path={P} set={{ id: c.id, to: 'sending' }} submit={`Send to ${c.audience === 'cardholders' ? d.audience.cardholders : d.audience.all} people`} done="Sending started." confirm={`"${c.name ?? c.subject}" goes to everyone in this audience who agreed to news. An email cannot be called back.`} />
          <Do tier="admin" name="campaign_set" path={P} set={{ id: c.id, to: 'cancelled' }} submit="Discard" confirm="The draft is thrown away." /></div></>
        : <><p><strong>{c.subject}</strong></p><p>{c.heading}</p><p className="bubble">{c.body}</p>
          <p className="hint">{c.queued} emails queued · started {when(c.started_at) || 'not yet'}{c.finished_at ? ` · finished ${when(c.finished_at)}` : ''}</p>
          {c.status === 'sending' && <Do tier="admin" name="campaign_set" path={P} set={{ id: c.id, to: 'cancelled' }} submit="Stop sending" done="Stopped." confirm="People who have not got it yet will not get it." />}</>}
    </section>)}
  </>);
}
