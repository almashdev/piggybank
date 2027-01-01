import { stop } from '@almash/kit/time';
import { useState, type ReactNode } from 'react';
import { Badge, Button, H2, P, Said } from '../../ui/ui';
import { door } from '../../session';
import { dueDay, when } from '../../staff';
import { staffApi } from './api';
import { DoForm, Fold, Page, Section, Tap, type FormField } from './kit';

interface C { id: string; name: string; subject: string; heading: string; body: string; button_label: string | null; button_path: string | null; audience: string; promo_code: string | null; status: string; started_at: string | null; finished_at: string | null; queued: number;
  send_on: string | null; holiday: string | null; holiday_on: string | null; approved_at: string | null; approved_by: string | null; tested_at: string | null }
interface D { audience: { all: number; cardholders: number }; campaigns: C[]; ahead: Array<{ name: string; on: string }>; care: Array<[string, string]> }
const fields = (c?: C): FormField[] => [
  { name: 'name', label: 'Name (only the team sees it)', required: true, max: 80, initial: c?.name }, { name: 'send_on', label: 'Send date (it goes out at 10:00 Toronto time)', kind: 'date', initial: c?.send_on?.slice(0, 10) ?? '' },
  { name: 'audience', label: 'Who gets it', kind: 'select', options: [['all', 'Everyone who agreed to news'], ['cardholders', 'Only those with an account']], initial: c?.audience },
  { name: 'subject', label: 'Subject line', required: true, min: 5, max: 90, initial: c?.subject }, { name: 'heading', label: 'Heading', required: true, min: 3, max: 120, initial: c?.heading },
  { name: 'body', label: 'Text (an empty line starts a new paragraph)', kind: 'long', required: true, min: 20, max: 4000, initial: c?.body }, { name: 'button_label', label: 'Button text (optional)', max: 40, initial: c?.button_label ?? '' },
  { name: 'button_path', label: 'Button page, such as /fees', kind: 'url', initial: c?.button_path ?? '' }, { name: 'promo_code', label: 'Promo code to show (optional)', max: 20, initial: c?.promo_code ?? '' }];
const KIND: Record<string, 'ok' | 'warn' | 'accent'> = { sent: 'ok', scheduled: 'ok', draft: 'warn' };
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

/** The email campaigns on the growth desk: write, read and test for the growth role, and for an Admin also approve, send and stop. */
export function GrowthCampaigns({ top, admin }: { top: ReactNode; admin: boolean }) {
  const save = { tier: admin ? 'admin' as const : 'staff' as const, name: admin ? 'campaign_save' : 'growth_campaign_save', submit: 'Save draft', done: 'Draft saved.' };
  return (
    <Page<D> load={() => door.read<D>('staff', 'growth', { view: 'campaigns' })} topics={['growth']}>
      {(d, reload) => (<>{top}
        <P>{`Who can be reached today: ${people(d.audience.all)} agreed to news, ${d.audience.cardholders} of them with an account.`}</P>
        <Section title="Holidays in the next 90 days" hint="A draft is written 21 days ahead of each one. Finish the wording, send yourself a test, then an Admin approves it. Nothing goes out without that approval.">
          {d.ahead.map((h) => <P key={`${h.name}${h.on}`}>{`${h.name}: ${dueDay(h.on)}${d.campaigns.some((c) => c.holiday_on?.slice(0, 10) === h.on && c.holiday === h.name) ? ', draft made' : ''}`}</P>)}</Section>
        <Fold title="Write a new campaign">{(close) => <DoForm {...save} fields={fields()} onDone={() => { close(); reload(); }} />}</Fold>
        {d.campaigns.length ? null : <P quiet>No campaigns yet. The first holiday draft appears 21 days before the day.</P>}
        {d.campaigns.map((c) => <Campaign key={c.id} c={c} admin={admin} reach={c.audience === 'cardholders' ? d.audience.cardholders : d.audience.all} save={save} reload={reload} />)}
        <Section title="Days to treat with care" hint="Heritage months and days of remembrance. A plain, respectful post fits; a sale does not.">{d.care.map(([w, n]) => <P key={n}>{`${n}: ${w}`}</P>)}</Section>
      </>)}
    </Page>
  );
}

function Campaign({ c, admin, reach, save, reload }: { c: C; admin: boolean; reach: number; save: { tier: 'admin' | 'staff'; name: string; submit: string; done: string }; reload: () => void }) {
  const open = c.status === 'draft' || c.status === 'scheduled';
  const facts = [c.holiday && c.holiday_on ? `${c.holiday} is on ${dueDay(c.holiday_on)}` : '', ...(open ? [c.send_on ? `Goes out ${dueDay(c.send_on)}` : 'No send date yet', c.tested_at ? `Test sent ${when(c.tested_at)}` : 'No test sent yet'] : []), c.approved_at ? `Approved by ${c.approved_by ?? 'an Admin'} ${when(c.approved_at)}` : ''].filter(Boolean).join(' · ');
  const set = { tier: 'admin' as const, name: 'campaign_set', onDone: reload };
  return (
    <Section title={c.name} hint={facts || undefined}>
      <Badge kind={KIND[c.status] ?? 'accent'}>{c.status}</Badge>
      <P>{c.subject}</P>
      {c.status === 'draft' ? <Fold title="Edit">{(close) => <DoForm {...save} set={{ id: c.id }} fields={fields(c)} reset={false} onDone={() => { close(); reload(); }} />}</Fold> : null}
      {open ? <>
        <Fold title="Read it as people will">{() => <>
          <P quiet>{`Subject: ${c.subject}`}</P><H2>{c.heading}</H2>{c.body.split(/\n\s*\n/).map((p, i) => <P key={i}>{p}</P>)}
          {c.promo_code ? <P>{`Promo code: ${c.promo_code}`}</P> : null}{c.button_label ? <P>{`Button: ${c.button_label}${c.button_path ? `, opens ${c.button_path}` : ''}`}</P> : null}
          <P quiet>Send a test to yourself to see the finished email with its look and footer.</P></>}</Fold>
        <TestToMe id={c.id} reload={reload} />
        {admin && c.status === 'draft' ? <>
          <Tap {...set} kind="primary" title="Approve for its send date" set={{ id: c.id, to: 'scheduled' }} done="Approved. It goes out on its day." />
          {reach === 0 ? <P quiet>Nobody in this audience has agreed to news yet, so there is nobody to send it to.</P> : <Tap {...set} title={`Send to ${people(reach)} now`} set={{ id: c.id, to: 'sending' }} done="Sending started." confirm={`"${c.name || c.subject}" goes to everyone in this audience who agreed to news. An email cannot be called back.`} />}</> : null}
        {admin && c.status === 'scheduled' ? <Tap {...set} title="Take the approval back" set={{ id: c.id, to: 'draft' }} done="Back to draft." /> : null}
        {admin ? <Tap {...set} title="Discard" set={{ id: c.id, to: 'cancelled' }} done="Discarded." confirm="The draft is thrown away." /> : c.status === 'draft' ? <P quiet>An Admin approves and schedules it.</P> : null}
      </> : <>
        <P quiet>{c.heading}</P><P quiet>{c.body}</P>
        <P quiet>{`${c.queued} ${c.queued === 1 ? 'email' : 'emails'} queued. Started ${when(c.started_at) || 'not yet'}${c.finished_at ? `, finished ${stop(when(c.finished_at))}` : '.'}`}</P>
        {admin && c.status === 'sending' ? <Tap {...set} title="Stop sending" set={{ id: c.id, to: 'cancelled' }} done="Stopped." confirm="People who have not got it yet will not get it." /> : null}</>}
    </Section>
  );
}

function TestToMe({ id, reload }: { id: string; reload: () => void }) {
  const [busy, setBusy] = useState(false), [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const send = async () => { setBusy(true); const r = await staffApi.campaignTest(id); setBusy(false); setSaid(r.ok ? { ok: true, text: r.data.say } : { ok: false, text: r.error }); if (r.ok) reload(); };
  return <><Button title="Send a test to me" kind="quiet" busy={busy} onPress={send} />{said ? <Said ok={said.ok}>{said.text}</Said> : null}</>;
}
