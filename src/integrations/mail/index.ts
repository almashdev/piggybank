// Email senders (kit 0.4): every category goes through Amazon SES. With PB_FAKE_INTEGRATIONS=1 (local, tests) a fake records
// the mail. Each returns an id or an error.
import { sesConfig, type SesMail } from '@almash/kit/src/email/ses.ts';
import { FakeSender, sesSender, type MailSender } from '@almash/kit/src/email/outbox.ts';

const g = globalThis as { __pbFakeMail?: FakeSender };
export const fakeMail = (): FakeSender => (g.__pbFakeMail ??= new FakeSender());

export function senders(): Record<'ses' | 'fake', MailSender | undefined> {
  if (process.env.PB_FAKE_INTEGRATIONS === '1') return { fake: fakeMail(), ses: undefined };
  const ses = sesConfig((k) => process.env[k]);
  return { ses: ses ? sesSender(ses) : undefined, fake: undefined };
}

/** Every category goes through SES (marketing and the rest), so there is one sender reputation to keep. */
export const providerOrder = (): Array<'ses'> => ['ses'];

/** Send one mail through the first provider that accepts it. An error of kind "email" stops the chain: that one email is at fault (`own`), not the sending. */
export async function sendMail(m: SesMail): Promise<{ ok: true; provider: string; id: string } | { ok: false; error: string; own: boolean }> {
  const s = senders();
  const list = s.fake ? [['fake', s.fake] as const] : providerOrder().flatMap((n) => (s[n] ? [[n, s[n]!] as const] : []));
  if (!list.length) return { ok: false, error: 'no email provider is configured', own: false };
  let last = '', own = false;
  for (const [name, sender] of list) {
    const r = await sender.send(m);
    if ('id' in r) return { ok: true, provider: name, id: r.id };
    last = `${name}: ${r.error}`;
    if (r.kind === 'email') { own = true; break; }
  }
  return { ok: false, error: last, own };
}
