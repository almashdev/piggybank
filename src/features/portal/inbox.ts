// The one inbox: what a conversation's address looks like and which channel is which. No imports: unit tested.
export const CHANNELS = { telegram: 'Telegram', chat: 'Website chat', support: 'Support', case: 'Cases', social: 'Social', lead: 'Forms' } as const;
export type Channel = keyof typeof CHANNELS;
/** "telegram:555010077" to its parts; anything that is not one conversation is null. */
export function parseOpen(v: string | undefined): { channel: Channel; ref: string } | null {
  const m = /^([a-z]+):(.+)$/.exec(v ?? '');
  if (!m || !Object.hasOwn(CHANNELS, m[1]!)) return null;
  const ok = m[1] === 'telegram' ? /^-?\d{1,20}$/.test(m[2]!) : /^[0-9a-f-]{36}$/.test(m[2]!);
  return ok ? { channel: m[1] as Channel, ref: m[2]! } : null;
}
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
