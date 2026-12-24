import { usd, type Home } from './account.ts';

// What the widget shows (pure). Every state has words of its own, so the widget is never an empty box, and "signed_out" is
// written only by a sign-out: a widget that finds no snapshot says "Open PiggyBank", never that the person is signed out.
export type Snap = { v: 1; state: 'card' | 'no_card' | 'signed_out'; title: string; line: string; last4: string; balance: string; recent: string; at: string };
export function snapshot(h: Home | null, showBalance: boolean, now = new Date()): Snap {
  const at = now.toISOString(), base = { v: 1 as const, last4: '', balance: '', recent: '', at };
  if (!h) return { ...base, state: 'signed_out', title: 'PiggyBank', line: 'Open the app to sign in' };
  const c = h.cards.find((x) => x.status === 'active') ?? h.cards.find((x) => x.status === 'frozen');
  if (!c) return { ...base, state: 'no_card', title: 'PiggyBank', line: 'Your card is being made' };
  const t = h.recent.find((x) => x.status !== 'declined');
  return { ...base, state: 'card', title: c.nickname || 'Your card', line: c.status === 'frozen' ? 'Frozen' : 'Active', last4: c.last4 ?? '', balance: showBalance ? usd(h.balance_cents) : 'Balance hidden', recent: showBalance && t ? `${t.merchant} ${usd(t.amount_cents)}` : '' };
}
