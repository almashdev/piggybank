import 'server-only';
import { call } from '@/lib/db/repo';
import { renderEmail, type Vars } from '../../emails/src/templates.ts';
import { botLink } from '@/integrations/telegram';
import { env } from '@/lib/server/env';
import { publicSettings, unsubUrl } from './public';

/** Render one catalogue email in the brand theme and queue it. The outbox job sends it within a minute. */
export async function queueEmail(code: string, to: string, vars: Vars = {}, dedupe?: string): Promise<void> {
  const s = await publicSettings();
  const r = renderEmail(code, { bot_url: s.telegram_bot ? botLink(s.telegram_bot) : '', ...vars },
    { site: env.origin(), legalEntity: s.legal_entity, postalAddress: s.postal_address, supportEmail: s.support_email, bot: s.telegram_bot }, unsubUrl(to));
  // The cardholder's own choice: send now, skip (switched off, the update stays in the portal) or hold for the digest. Locked kinds always send.
  const route = r.category === 'marketing' ? null : await call<{ email: 'send' | 'skip' | 'hold' }>('notice_route', { p: { code, to } }).catch(() => ({ email: 'send' as const }));
  if (!route || route.email === 'send') await call('email_queue', { p: { to, code, subject: r.subject, html: r.html, text: r.text, category: r.category, dedupe, unsubscribe_url: r.category === 'marketing' ? unsubUrl(to) : undefined } });
  // The same news as an update in the cardholder portal and a push notice, and by Telegram when it is urgent. The email
  // is already queued: a failure here never stops it.
  if (r.category !== 'marketing') await call('notice_after_email', { p: { code, to, vars, dedupe: dedupe ?? null } }).catch(() => undefined);
}
export async function queueAdmins(code: string, vars: Vars = {}, dedupe?: string): Promise<void> {
  const to = await call<string[]>('staff_emails', { p_admin_only: true });
  for (const a of to) await queueEmail(code, a, vars, dedupe ? `${dedupe}:${a}` : undefined);
}
