import { BRAND } from './brand.ts';
import type { Mail } from './layout.ts';

// More cardholder emails (migrations 0067 and 0068): the same news as the account notice, the push and the bot message.
type Vars = Record<string, string | number | null | undefined>;
const v = (x: Vars, k: string, d = ''): string => (x[k] === null || x[k] === undefined || x[k] === '' ? d : String(x[k]));
type Spec = { subject: (x: Vars) => string; pre: (x: Vars) => string; p: (x: Vars) => string[]; button: [string, string] };
const S: Record<string, Spec> = {
  cards_status: { subject: (x) => `${v(x, 'count')} cards are ${v(x, 'status')}`, pre: (x) => `${v(x, 'who')} did this.`, p: (x) => [`${v(x, 'who')} did this for ${v(x, 'count')} cards at once.`, 'If this was not you, message support now.'], button: ['Open cards', '/account/cards'] },
  leaderboard_prize: { subject: (x) => `You won ${v(x, 'amount')}`, pre: (x) => `Place ${v(x, 'place')} on the ${v(x, 'month')} leaderboard.`, p: (x) => [`Place ${v(x, 'place')} on the ${v(x, 'month')} referral leaderboard. The prize is on your card.`, `Your balance is ${v(x, 'balance')}.`], button: ['Open Refer', '/account/referral'] },
  tier_renewal: { subject: (x) => `Your ${v(x, 'tier')} year ends on ${v(x, 'date')}`, pre: (x) => `Renew it for ${v(x, 'price')}.`, p: (x) => [`Renew ${v(x, 'tier')} for ${v(x, 'price')} from your balance, or spend ${v(x, 'needed')} more to keep it.`, 'Nothing is charged by itself. Your points stay yours either way.'], button: ['See your tier', '/account/tier'] },
  referral_joined: { subject: () => 'A friend joined with your code', pre: (x) => `${v(x, 'alias')} is in.`, p: (x) => [`${v(x, 'alias')} joined with your code.`, `You earn from their card spend once they have spent ${v(x, 'active')}.`], button: ['Open Refer', '/account/referral'] },
  referral_paid: { subject: (x) => `${v(x, 'amount')} from your friends`, pre: (x) => `For ${v(x, 'day')}.`, p: (x) => [`Your referral earnings for ${v(x, 'day')} are on your card: ${v(x, 'amount')}.`, `Your balance is ${v(x, 'balance')}.`], button: ['Open Refer', '/account/referral'] },
  subscription_change: { subject: (x) => `${v(x, 'merchant')} went up to ${v(x, 'amount')}`, pre: (x) => `It was ${v(x, 'before')} last time.`, p: (x) => [`${v(x, 'merchant')} took ${v(x, 'amount')}. Last time it was ${v(x, 'before')}.`, 'You can block it for good in Subscriptions, in one tap.'], button: ['Open Subscriptions', '/account/subscriptions'] },
  vault_free: { subject: () => 'A Vault number is free', pre: () => 'You are on the waitlist.', p: () => ['A numbered Vault card is free and you are on the waitlist.', 'Pick your number on the tier page while it is free.'], button: ['Pick a number', '/account/tier'] },
  wallet_ready: { subject: () => 'Apple Pay and Google Pay are here', pre: () => 'Add your card to your phone.', p: () => ['You asked us to tell you: your card works with Apple Pay and Google Pay now.', 'Open Cards to add it to your phone.'], button: ['Open cards', '/account/cards'] }
};
export const HOLDER_TEMPLATES: Record<string, (x: Vars) => Mail> = Object.fromEntries(Object.entries(S).map(([code, s]) => [code, (x: Vars): Mail => ({
  category: 'transactional', subject: s.subject(x).slice(0, 88), preheader: s.pre(x).slice(0, 120), blocks: [{ h: s.subject(x) }, ...s.p(x).map((p) => ({ p })), { button: { label: s.button[0], href: `${BRAND.site}${s.button[1]}` } }]
})]));
