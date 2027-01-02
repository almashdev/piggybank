// The one inbox: what a conversation's address looks like and which channel is which. No imports: unit tested.
export const CHANNELS = { telegram: 'Telegram', email: 'Email', chat: 'Website chat', support: 'Support', case: 'Cases', social: 'Social', lead: 'Forms' } as const;
export type Channel = keyof typeof CHANNELS;
/** "telegram:555010077" to its parts; anything that is not one conversation is null. */
export function parseOpen(v: string | undefined): { channel: Channel; ref: string } | null {
  const m = /^([a-z]+):(.+)$/.exec(v ?? '');
  if (!m || !Object.hasOwn(CHANNELS, m[1]!)) return null;
  const ok = m[1] === 'telegram' ? /^-?\d{1,20}$/.test(m[2]!) : /^[0-9a-f-]{36}$/.test(m[2]!);
  return ok ? { channel: m[1] as Channel, ref: m[2]! } : null;
}
/** Why an email was set aside, in plain words. */
export const ASIDE = { automatic: 'Sent by a machine', list: 'A newsletter', spam: 'Spam', pitch: 'Somebody who sells to us', receipt: 'A receipt or a bill', code: 'A sign-in code', bank: 'From a bank', virus: 'It carries a virus', forged: 'The sender is forged', bounce: 'An email of ours that came back', loop: 'From our own address',
  too_many: 'More than 20 emails in one day from this address', many_new: 'Over the daily limit for new addresses', stop: 'They asked to stop our news, and we did' } as const;
export type Aside = keyof typeof ASIDE;
export const asideWords = (why: string | null | undefined): string => (why && Object.hasOwn(ASIDE, why) ? ASIDE[why as Aside] : 'Set aside');
/** A code, a bank notice or a virus has nobody to answer: the database refuses it too. */
export const maybeCustomer = (why: string | null | undefined): boolean => !['code', 'bank', 'virus'].includes(why ?? '');
/** A page's address in words where the address says nothing. */
export const pageName = (path: string | null | undefined, none = ''): string => (path === '/' ? 'Home page' : path || none);
export function inboxHref(p: { show?: string; channel?: string; q?: string; open?: string }): string {
  const u = new URLSearchParams();
  if (p.show && p.show !== 'waiting') u.set('show', p.show);
  if (p.channel) u.set('channel', p.channel);
  if (p.q) u.set('q', p.q);
  if (p.open) u.set('open', p.open);
  const s = u.toString().replace(/%3A/g, ':');
  return s ? `/staff/inbox?${s}` : '/staff/inbox';
}
