// The cardholder's places, in one list: the phone bar takes the first four and "More", the desktop side menu and the
// More page show them all.
export interface Place { href: string; name: string; hint: string; icon: string }
export const PLACES: Array<{ group: string; items: Place[] }> = [
  { group: 'Money', items: [
    { href: '/account', name: 'Home', hint: 'Your balance and latest payments', icon: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z' },
    { href: '/account/cards', name: 'Cards', hint: 'Freeze, limits, locks, new cards', icon: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18M7 15h3' },
    { href: '/account/topup', name: 'Top up', hint: 'Add money with crypto', icon: 'M12 4v16M4 12h16' },
    { href: '/account/transactions', name: 'Payments', hint: 'Every payment, search, statements', icon: 'M5 4h14v16l-3-2-2 2-2-2-2 2-2-2-3 2zM9 9h6M9 13h6' }] },
  { group: 'Explore', items: [
    { href: '/account/spending', name: 'Spending', hint: 'Where your money goes, month by month', icon: 'M12 3v9h9A9 9 0 1 1 12 3zM16 3.9A9 9 0 0 1 20.1 8H16z' },
    { href: '/account/subscriptions', name: 'Subscriptions', hint: 'What repeats, price rises, block', icon: 'M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5' },
    { href: '/account/concierge', name: 'Concierge', hint: 'Travel, tickets and offers from partners', icon: 'M4 18h16M6 18a6 6 0 0 1 12 0M12 12V9M10 9h4' }] },
  { group: 'Rewards', items: [
    { href: '/account/rewards', name: 'Points', hint: 'What you earned and how to use it', icon: 'M12 3l2.7 5.8 6.3.7-4.7 4.2 1.3 6.3L12 16.8 6.4 20l1.3-6.3L3 9.5l6.3-.7z' },
    { href: '/account/tier', name: 'Tier', hint: 'Piglet, Truffle, Vault', icon: 'M4 8l4 4 4-7 4 7 4-4-2 10H6z' },
    { href: '/account/referral', name: 'Refer a friend', hint: 'Your link, earnings, leaderboard', icon: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M18 8v6M15 11h6' }] },
  { group: 'Your account', items: [
    { href: '/account/cases', name: 'Help', hint: 'Talk to a person, cases, disputes', icon: 'M4 5h16v11H9l-5 4zM9 10h6' },
    { href: '/account/updates', name: 'Updates', hint: 'Everything we sent you', icon: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4' },
    { href: '/account/security', name: 'Security', hint: 'PIN, recovery codes, sign-ins', icon: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4' },
    { href: '/account/settings', name: 'Settings', hint: 'Email, Telegram, notifications', icon: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4' }] }];
export const MORE_ICON = 'M5 12h.01M12 12h.01M19 12h.01';
const all = PLACES.flatMap((g) => g.items);
/** The place a page belongs to: the longest match, so /account/cards/physical lights up Cards. */
export function placeOf(path: string): string {
  return all.map((p) => p.href).filter((h) => path === h || (h !== '/account' && path.startsWith(`${h}/`))).sort((a, b) => b.length - a.length)[0] ?? '';
}
/** What lights up in the phone bar: its own four places (Spending and Subscriptions are tabs of Payments), or "More". */
export const barOf = (path: string): string => { let p = placeOf(path); if (p === '/account/spending' || p === '/account/subscriptions') p = '/account/transactions'; return PLACES[0]!.items.some((i) => i.href === p) ? p : '/account/more'; };
