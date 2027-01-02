import { stop } from '@almash/kit/time';
import { ActionForm } from '@/components/client';
import { Do, when } from '@/features/portal/ui';
import { testCampaign } from '@/server/actions/growth';
import { campaignHtml } from '@/server/mail';
import { F, day, longDay } from './fields';
import { holidaysBetween, torontoToday } from './holidays';

// The email campaigns, on the growth desk (write, preview, test to yourself) and in Admin (the same, plus approve and send).
export interface Campaign { id: string; name: string; subject: string; heading: string; body: string; button_label: string | null; button_path: string | null; audience: string; promo_code: string | null; status: string; started_at: string | null; finished_at: string | null; queued: number;
  send_on: string | null; holiday: string | null; holiday_on: string | null; approved_at: string | null; approved_by: string | null; tested_at: string | null }
export interface CampaignData { audience: { all: number; cardholders: number }; campaigns: Campaign[] }

function Fields({ c }: { c?: Campaign }) {
  const k = c?.id.slice(0, 8) ?? 'new';
  return (<div className="gf">
    <F id={`cn-${k}`} label="Name (only the team sees it)"><input className="input" name="name" defaultValue={c?.name} required maxLength={80} /></F>
    <F id={`cd-${k}`} label="Send date (it goes out at 10:00 Toronto time)"><input className="input" name="send_on" type="date" defaultValue={day(c?.send_on)} min={torontoToday()} /></F>
    <F id={`cu-${k}`} label="Who gets it"><select className="input" name="audience" defaultValue={c?.audience ?? 'all'}><option value="all">Everyone who agreed to news</option><option value="cardholders">Only those with an account</option></select></F>
    <F id={`cs-${k}`} label="Subject line" wide><input className="input" name="subject" defaultValue={c?.subject} required minLength={5} maxLength={90} /></F>
    <F id={`ch-${k}`} label="Heading" wide><input className="input" name="heading" defaultValue={c?.heading} required minLength={3} maxLength={120} /></F>
    <F id={`cb-${k}`} label="Text (an empty line starts a new paragraph)" wide><textarea className="input" name="body" defaultValue={c?.body} required minLength={20} maxLength={4000} rows={6} /></F>
    <F id={`cl-${k}`} label="Button text (optional)"><input className="input" name="button_label" defaultValue={c?.button_label ?? ''} maxLength={40} /></F>
    <F id={`cp-${k}`} label="Button page, such as /fees"><input className="input" name="button_path" defaultValue={c?.button_path ?? ''} pattern="/[^ ]*" /></F>
    <F id={`cc-${k}`} label="Promo code to show (optional)"><input className="input" name="promo_code" defaultValue={c?.promo_code ?? ''} maxLength={20} /></F>
  </div>);
}
const TONE: Record<string, string> = { sent: 'ok', scheduled: 'active', sending: 'new', cancelled: 'off', draft: 'pending' };
const State = ({ s }: { s: string }) => <span className={`badge badge--${TONE[s] ?? s}`}>{s === 'draft' ? 'draft' : s}</span>;

export async function Campaigns({ d, path, admin }: { d: CampaignData; path: string; admin: boolean }) {
  const today = torontoToday(), ahead = holidaysBetween(today, 90), tier = admin ? 'admin' as const : 'staff' as const, save = admin ? 'campaign_save' : 'growth_campaign_save';
  const html = new Map(await Promise.all(d.campaigns.filter((c) => c.status === 'draft' || c.status === 'scheduled').map(async (c) => [c.id, await campaignHtml({ subject: c.subject, heading: c.heading, body: c.body, promo_code: c.promo_code ?? '', button_label: c.button_label ?? '', button_path: c.button_path ?? '' })] as const)));
  const people = (c: Campaign) => (c.audience === 'cardholders' ? d.audience.cardholders : d.audience.all);
  return (<>
    <p>{`Who can be reached today: ${d.audience.all} ${d.audience.all === 1 ? 'person' : 'people'} agreed to news, ${d.audience.cardholders} of them with an account.`}</p>
    <section className="panel"><h2>Holidays in the next 90 days</h2>
      <p className="hint">A draft is written 21 days ahead of each one. Finish the wording, send yourself a test, then an Admin approves it. Nothing goes out without that approval.</p>
      <ul className="facts-line">{ahead.map((h) => <li key={h.key}><b>{h.name}</b> {longDay(h.on)}{d.campaigns.some((c) => day(c.holiday_on) === h.on && c.holiday === h.name) ? ', draft made' : ''}</li>)}</ul></section>
    <section className="panel"><details><summary>Write a new campaign</summary><Do tier={tier} name={save} path={path} submit="Save draft" done="Draft saved." inline={false}><Fields /></Do></details></section>
    {!d.campaigns.length && <p className="empty">No campaigns yet. The first holiday draft appears 21 days before the day.</p>}
    {d.campaigns.map((c) => <section className="panel" key={c.id} id={c.id} data-row={c.id}><h2>{c.name} <State s={c.status} /></h2>
      <ul className="facts-line">{c.holiday && <li><b>{c.holiday}</b> is on {longDay(day(c.holiday_on))}</li>}{html.has(c.id) && <><li>{c.send_on ? <>Goes out <b>{longDay(day(c.send_on))}</b></> : 'No send date yet'}</li><li>{c.tested_at ? `Test sent ${when(c.tested_at)}` : 'No test sent yet'}</li></>}{c.approved_at && <li>Approved by {c.approved_by ?? 'an Admin'} {when(c.approved_at)}</li>}</ul>
      <p><strong>{c.subject}</strong></p>
      {c.status === 'draft' && <details><summary>Edit</summary><Do tier={tier} name={save} path={path} set={{ id: c.id }} submit="Save draft" done="Draft saved." inline={false}><Fields c={c} /></Do></details>}
      {html.has(c.id) && <><details><summary>Preview the email</summary>
        {/* our own template with every value escaped; the empty sandbox runs no script and opens no page */}
        <iframe className="mail-preview" title={`Preview of ${c.name}`} sandbox="" srcDoc={html.get(c.id)} loading="lazy" /></details>
        <div className="row"><ActionForm action={testCampaign} submit="Send a test to me" className="inline" small><input type="hidden" name="id" value={c.id} /><input type="hidden" name="path" value={path} /></ActionForm>
          {admin && c.status === 'draft' && <Do tier="admin" name="campaign_set" path={path} set={{ id: c.id, to: 'scheduled' }} submit="Approve for its send date" done="Approved. It goes out on its day." />}
          {admin && c.status === 'scheduled' && <Do tier="admin" name="campaign_set" path={path} set={{ id: c.id, to: 'draft' }} submit="Take the approval back" done="Back to draft." />}
          {admin && <Do tier="admin" name="campaign_set" path={path} set={{ id: c.id, to: 'cancelled' }} submit="Discard" done="Discarded." confirm="The draft is thrown away." />}</div>
        {admin && c.status === 'draft' && <details><summary>Send it now instead</summary>{people(c) === 0 ? <p className="hint">Nobody in this audience has agreed to news yet, so there is nobody to send it to.</p> : <Do tier="admin" name="campaign_set" path={path} set={{ id: c.id, to: 'sending' }} submit={`Send to ${people(c)} ${people(c) === 1 ? 'person' : 'people'} now`} done="Sending started." confirm={`"${c.name || c.subject}" goes to everyone in this audience who agreed to news. An email cannot be called back.`} />}</details>}
        {!admin && c.status === 'draft' && <p className="hint">An Admin approves and schedules it.</p>}</>}
      {!html.has(c.id) && <><p>{c.heading}</p><p className="bubble">{c.body}</p><p className="hint">{c.queued} {c.queued === 1 ? 'email' : 'emails'} queued. Started {when(c.started_at) || 'not yet'}{c.finished_at ? `, finished ${stop(when(c.finished_at))}` : '.'}</p>
        {admin && c.status === 'sending' && <Do tier="admin" name="campaign_set" path={path} set={{ id: c.id, to: 'cancelled' }} submit="Stop sending" done="Stopped." confirm="People who have not got it yet will not get it." />}</>}
    </section>)}
  </>);
}
