// Two accounts of one person become one (0152): the shapes and the words, for the site. The app keeps the same ones in src/merge.ts.
export interface MergeSide { id: string; name: string; joined: string; tier: string; balance_cents: number; points: number; points_pending: number; email: boolean; telegram: boolean; passkeys: number; cards: number; payments: number; topups: number; orders: number; friends: number }
export interface MergeView { into: string | null; into_name: string | null; emails: string[];
  joined: Array<{ id: string; at: string; by: string | null; approver: string | null; moved: { balance_cents: number; points: number; cards: number } }>;
  open: { id: string; status: 'asked' | 'proven' | 'waiting'; reason: string; keep: MergeSide; drop: MergeSide; keep_ok: string | null; drop_ok: string | null; expires_at: string; by: string | null; why: string[]; money: boolean } | null }
/** What the person sees on the Security page. */
export interface MyMerge { id: string; other: string; stays: boolean; mine: boolean; theirs: boolean; until: string }
const usd = (c: number) => `$${(c / 100).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, n = (x: number) => x.toLocaleString('en-CA');
const ways = (s: MergeSide) => [s.email && 'email', s.telegram && 'Telegram', s.passkeys > 0 && `${s.passkeys} ${s.passkeys === 1 ? 'passkey' : 'passkeys'}`].filter(Boolean).join(', ') || 'none';
/** The preview: each account as it is, and the one account after it. */
export const mergeRows = (k: MergeSide, d: MergeSide): Array<[what: string, stays: string, goes: string, after: string]> => [
  ['Balance', usd(k.balance_cents), usd(d.balance_cents), usd(k.balance_cents + d.balance_cents)],
  ['Points to use', n(k.points), n(d.points), n(k.points + d.points)], ['Points that wait', n(k.points_pending), n(d.points_pending), n(k.points_pending + d.points_pending)],
  ['Cards that are open', n(k.cards), n(d.cards), n(k.cards + d.cards)], ['Card payments', n(k.payments), n(d.payments), n(k.payments + d.payments)], ['Top-ups', n(k.topups), n(d.topups), n(k.topups + d.topups)],
  ['Concierge orders', n(k.orders), n(d.orders), n(k.orders + d.orders)], ['Friends invited', n(k.friends), n(d.friends), n(k.friends + d.friends)], ['Ways to sign in', ways(k), ways(d), 'All of them'], ['Tier', k.tier, d.tier, k.tier === d.tier ? k.tier : 'The higher one']];
export const mergeStep = (m: NonNullable<MergeView['open']>): string => (m.status === 'waiting' ? 'A second Admin is asked to approve it, because one of the accounts holds money or points.' : m.status === 'proven' ? 'The person confirmed both accounts.'
  : m.keep_ok || m.drop_ok ? 'The person confirmed one account. The other one is still to come.' : 'The person is asked in both accounts. Nothing is confirmed yet.');
/** An address of a joined account: what came with it goes with it, and what signs in after that (0152). */
export interface MoreEmail { email: string; passkeys: number; telegram: boolean; left: { email: string | null; passkeys: number; telegram: boolean } }
const keys = (c: number) => `${c} ${c === 1 ? 'passkey' : 'passkeys'}`, join = (a: Array<string | false | null>) => a.filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1');
/** "1 passkey and Telegram", or nothing. */
export const goesWith = (e: Pick<MoreEmail, 'passkeys' | 'telegram'>): string => join([e.passkeys > 0 && keys(e.passkeys), e.telegram && 'your Telegram account']);
export const staysWith = (e: MoreEmail): string => join([e.left.email && `links to ${e.left.email}`, e.left.telegram && 'your Telegram account', e.left.passkeys > 0 && keys(e.left.passkeys)]);
/** Before the address is removed. */
export const beforeRemove = (e: MoreEmail): string => `${goesWith(e) ? `This also removes ${goesWith(e)}. ` : ''}After that you sign in with ${staysWith(e) || 'nothing: add another way first'}.`;
