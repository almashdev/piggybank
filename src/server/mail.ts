import 'server-only';
import { call } from '@/lib/db/repo';
import { renderEmail, type Vars } from '../../emails/src/templates.ts';
import { botLink } from '@/integrations/telegram';
import { publicSettings, unsubUrl } from './public';

/** Render one catalogue email in the brand theme and queue it. The outbox job sends it within a minute. */
export async function queueEmail(code: string, to: string, vars: Vars = {}, dedupe?: string): Promise<void> {
  const s = await publicSettings();
  const r = renderEmail(code, { bot_url: s.telegram_bot ? botLink(s.telegram_bot) : '', ...vars },
    { legalEntity: s.legal_entity, postalAddress: s.postal_address, supportEmail: s.support_email, bot: s.telegram_bot }, unsubUrl(to));
  await call('email_queue', { p: { to, code, subject: r.subject, html: r.html, text: r.text, category: r.category, dedupe, unsubscribe_url: r.category === 'marketing' ? unsubUrl(to) : undefined } });
}
export async function queueAdmins(code: string, vars: Vars = {}, dedupe?: string): Promise<void> {
  const to = await call<string[]>('staff_emails', { p_admin_only: true });
  for (const a of to) await queueEmail(code, a, vars, dedupe ? `${dedupe}:${a}` : undefined);
}
