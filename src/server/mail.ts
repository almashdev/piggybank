import 'server-only';
import { call } from '@/lib/db/repo';
import { renderEmail, type Vars } from '../../emails/src/templates.ts';
import type { EmailBrand } from '../../emails/src/licensee.ts';
import { botLink } from '@/integrations/telegram';
import { forEachRow } from '@/lib/each';
import { env } from '@/lib/server/env';
import type { GreetingRow, GreetingWords } from '@almash/kit/greetings/model';
import { goodUntil } from './mail-limits';
import { publicSettings, unsubUrl } from './public';

type Asked = { id: number; code: string; to: string; vars: Record<string, string>; dedupe: string };
/** The emails the database asked for: each is marked as done after it is in the outbox. One that fails is offered again in ten minutes and never
 *  stops the others. */
export async function queueAsked(list: 'card' | 'comms' | 'staff', limit: number, vars: (m: Asked) => Record<string, string> = (m) => m.vars): Promise<number> {
  const due = await call<Asked[]>(`${list}_mail_due`, { p_limit: limit });
  await forEachRow(due, async (m) => { await queueEmail(m.code, m.to, vars(m), m.dedupe); await call('mail_queued', { p_list: list, p_id: m.id }); });
  return due.length;
}
/** Render one catalogue email in the brand theme and queue it. The outbox job sends it within a minute. False: the address is blocked, nothing goes out. */
export async function queueEmail(code: string, to: string, vars: Vars = {}, dedupe?: string, business?: string | null, /** an entry for the person's calendar, attached */ calendar?: string): Promise<boolean> {
  const s = await publicSettings();
  // an order at a licensee with a verified sending domain: its own brand and sender name (null: ours)
  const brand = business ? await call<EmailBrand | null>('email_brand', { p_business: business }).catch(() => null) : null;
  const r = renderEmail(code, { bot_url: s.telegram_bot ? botLink(s.telegram_bot) : '', ...vars },
    { site: env.origin(), legalEntity: s.legal_entity, postalAddress: s.postal_address, supportEmail: s.support_email, bot: s.telegram_bot }, unsubUrl(to), brand);
  // The cardholder's own choice: send now, skip (switched off, the update stays in the portal) or hold for the digest. Locked kinds always send.
  const route = r.category === 'marketing' ? null : await call<{ email: 'send' | 'skip' | 'hold' }>('notice_route', { p: { code, to } }).catch(() => ({ email: 'send' as const }));
  const q = !route || route.email === 'send' ? await call<{ status: string }>('email_queue', { p: { to, code, subject: r.subject, html: r.html, text: r.text, category: r.category, dedupe, good_until: goodUntil(code, vars), calendar, invoice_id: code === 'invoice_sent' ? vars.invoice_id : undefined, business_id: brand ? business : undefined, unsubscribe_url: r.category === 'marketing' ? unsubUrl(to) : undefined } }) : null;
  // The same news as an update in the cardholder portal and a push notice, and by Telegram when it is urgent. The email
  // is already queued: a failure here never stops it.
  if (r.category !== 'marketing') await call('notice_after_email', { p: { code, to, vars, dedupe: dedupe ?? null } }).catch(() => undefined);
  return q?.status !== 'suppressed';
}
/** A campaign as people will get it, for the preview on the page. */
export async function campaignHtml(vars: Vars): Promise<string> {
  const s = await publicSettings();
  return renderEmail('marketing_campaign', vars, { legalEntity: s.legal_entity, postalAddress: s.postal_address, supportEmail: s.support_email, bot: s.telegram_bot }, unsubUrl('you@example.test')).html;
}
/** One test email of a campaign to the person who asks: the database gives the address. `write` is the caller's own door write. */
export async function sendCampaignTest(id: string, write: (name: string, p: Record<string, unknown>) => Promise<{ to: string; vars: Vars }>): Promise<string> {
  const r = await write('growth_campaign_test', { id });
  await queueEmail('campaign_test', r.to, r.vars);
  return `Test queued to ${r.to}. It arrives within a minute.`;
}
/** One holiday greeting: the database puts it in the outbox and marks the person in one step. False: already greeted, or no room today. */
export async function queueGreeting(row: GreetingRow, w: GreetingWords): Promise<boolean> {
  const s = await publicSettings(), stop = unsubUrl(row.email);
  if (!s.postal_address) throw new Error('A greeting needs the postal address (Settings, Brand)');
  const m = renderEmail('holiday_greeting', { greeting: w.subject, hello: w.hello, message: w.message, points: w.points, solemn: row.solemn ? 'yes' : '', terms: `${env.origin()}/rewards-terms` },
    { site: env.origin(), legalEntity: s.legal_entity, postalAddress: s.postal_address, supportEmail: s.support_email, bot: s.telegram_bot }, stop);
  return call<boolean>('greeting_queue', { p_run: row.run_id, p_email: row.email, p_subject: m.subject, p_html: m.html, p_text: m.text, p_unsubscribe: stop });
}
export async function queueAdmins(code: string, vars: Vars = {}, dedupe?: string): Promise<void> {
  const to = await call<string[]>('staff_emails', { p_admin_only: true });
  for (const a of to) await queueEmail(code, a, vars, dedupe ? `${dedupe}:${a}` : undefined);
}
