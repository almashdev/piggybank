// Email senders: Amazon SES, then the fallback provider. With PB_FAKE_INTEGRATIONS=1 (local, tests) a fake records
// the mail. Each returns an id or an error.
import { sesConfig, type SesMail } from '@kit/email/ses.ts';
import { FakeSender, resendSender, sesSender, type MailSender } from '@kit/email/outbox.ts';

const g = globalThis as { __pbFakeMail?: FakeSender };
export const fakeMail = (): FakeSender => (g.__pbFakeMail ??= new FakeSender());

export function senders(): Record<'ses' | 'resend' | 'fake', MailSender | undefined> {
  if (process.env.PB_FAKE_INTEGRATIONS === '1') return { fake: fakeMail(), ses: undefined, resend: undefined };
  const ses = sesConfig((k) => process.env[k]);
  return { ses: ses ? sesSender(ses) : undefined, resend: process.env.RESEND_API_KEY ? resendSender(process.env.RESEND_API_KEY) : undefined, fake: undefined };
}

/** The provider order for a category: transactional and staff mail goes by SES, then the fallback; marketing goes by
 *  the fallback provider only (owner rule), so the SES reputation carries only mail people asked for. */
export const providerOrder = (category: string): Array<'ses' | 'resend'> => (category === 'marketing' ? ['resend'] : ['ses', 'resend']);

/** Send one mail through the first provider that accepts it. An error of kind "email" stops the chain. */
export async function sendMail(m: SesMail, category = 'transactional'): Promise<{ ok: true; provider: string; id: string } | { ok: false; error: string }> {
  const s = senders();
  const list = s.fake ? [['fake', s.fake] as const] : providerOrder(category).flatMap((n) => (s[n] ? [[n, s[n]!] as const] : []));
  if (!list.length) return { ok: false, error: 'no email provider is configured' };
  let last = '';
  for (const [name, sender] of list) {
    const r = await sender.send(m);
    if ('id' in r) return { ok: true, provider: name, id: r.id };
    last = `${name}: ${r.error}`;
    if (r.kind === 'email') break;
  }
  return { ok: false, error: last };
}
