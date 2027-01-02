import type { Mail, Row } from './layout.ts';

// The card platform's emails: one layout for every card event, in the PiggyBank theme. Each is the same news as the
// portal update, the push notice and the bot message (the database sends those); money and security ones always go.
// Amounts, fees and balances are rows, never buried in a sentence.
type Vars = Record<string, string | number | null | undefined>;
const v = (x: Vars, k: string, d = ''): string => (x[k] === null || x[k] === undefined || x[k] === '' ? d : String(x[k]));
const up = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
type Spec = { subject: (x: Vars) => string; pre: (x: Vars) => string; h: (x: Vars) => string; p?: (x: Vars) => string[]; rows?: (x: Vars) => Row[]; list?: (x: Vars) => string[]; after?: (x: Vars) => string[]; button: [string, string]; link?: (x: Vars) => string };

/** Who changed the card. Only the person's own change says "you". */
const changedBy = (x: Vars): string => {
  const who = v(x, 'who');
  if (who === 'You') return 'You did this in the bot or in your account.';
  if (who === 'PiggyBank') return 'PiggyBank did this to keep your account safe. Your balance is safe. The reason and the next step are in your cases.';
  if (who === 'The card issuer') return 'The card issuer did this. Your balance is safe. Message support and we find out why.';
  return who ? `Changed by: ${who}.` : 'The change is in your account.';
};
const redeemedNote = (x: Vars): string => (/^on your card/.test(v(x, 'where')) ? 'You can undo it for 10 minutes, as long as the money is not spent.'
  : /^returned to you/.test(v(x, 'where')) ? 'The points are back in your account.' : 'You can follow it in Rewards.');

const S: Record<string, Spec> = {
  card_auth_ok: { subject: (x) => `${v(x, 'amount')} at ${v(x, 'merchant')}`, pre: (x) => `Balance ${v(x, 'balance')}.`, h: (x) => `${v(x, 'amount')} at ${v(x, 'merchant')}`,
    rows: (x) => [['Amount', v(x, 'amount')], ['Merchant', v(x, 'merchant')], ['Card', v(x, 'card')], ['Balance', v(x, 'balance')]], after: () => ['Not you? Freeze the card in one tap in the bot or in your account, then dispute the payment for free.'], button: ['See the payment', '/account/transactions'] },
  card_declined: { subject: (x) => `Declined: ${v(x, 'amount')} at ${v(x, 'merchant')}`, pre: (x) => v(x, 'reason'), h: (x) => `${v(x, 'amount')} at ${v(x, 'merchant')} was declined`,
    rows: (x) => [['Reason', v(x, 'reason', 'The payment was declined.')], ['What to do', up(v(x, 'fix', 'Message support and we look at it with you.'))], ['Card', v(x, 'card')], ['Fee', '$0.00']], button: ['Open your account', '/account/transactions'] },
  card_refund: { subject: (x) => `Refund: ${v(x, 'amount')} from ${v(x, 'merchant')}`, pre: (x) => `Balance ${v(x, 'balance')}.`, h: (x) => `${v(x, 'amount')} is back from ${v(x, 'merchant')}`,
    rows: (x) => [['Refund', v(x, 'amount')], ['Merchant', v(x, 'merchant')], ['Points removed', v(x, 'points', '0')], ['Balance', v(x, 'balance')]], button: ['See the payment', '/account/transactions'] },
  card_reversal: { subject: (x) => `Released: ${v(x, 'amount')} at ${v(x, 'merchant')}`, pre: (x) => `Balance ${v(x, 'balance')}.`, h: (x) => `${v(x, 'merchant')} released ${v(x, 'amount')}`,
    p: () => ['The hold is gone and the money is back in your balance.'], rows: (x) => [['Released', v(x, 'amount')], ['Merchant', v(x, 'merchant')], ['Balance', v(x, 'balance')]], button: ['See your payments', '/account/transactions'] },
  card_low_balance: { subject: (x) => `Low balance: ${v(x, 'balance')}`, pre: (x) => `Under your ${v(x, 'threshold')} alert.`, h: () => 'Your balance is low',
    rows: (x) => [['Balance', v(x, 'balance')], ['Your alert', v(x, 'threshold')]], after: () => ['Top up to keep paying. You see the exact amount that lands before you send.'], button: ['Top up', '/account/topup'] },
  fund_detected: { subject: (x) => `Top-up seen: ${v(x, 'sent')}`, pre: (x) => `${v(x, 'confirmations')} of ${v(x, 'needed')} confirmations.`, h: () => 'We see your top-up',
    rows: (x) => [['Sent', v(x, 'sent')], ['Confirmations', `${v(x, 'confirmations')} of ${v(x, 'needed')}`], ['Usual time', v(x, 'eta')]], after: () => ['We message you again the moment it lands.'], button: ['Follow it', '/account/topup'] },
  fund_credited: { subject: (x) => `${v(x, 'net')} is on your card`, pre: (x) => `You sent ${v(x, 'sent')}.`, h: (x) => `${v(x, 'net')} is on your card`,
    rows: (x) => [['You sent', v(x, 'sent')], ['Funding fee', v(x, 'fee')], ['On your card', v(x, 'net')], ['Balance', v(x, 'balance')]], after: () => ['The funding fee is the only fee. Spending costs nothing extra.'], button: ['Open your account', '/account'] },
  fund_held: { subject: () => 'Your top-up is on hold, and safe', pre: (x) => `Case ${v(x, 'case')}.`, h: () => 'Your top-up is on hold', rows: (x) => [['Deposit', v(x, 'sent')], ['Case', v(x, 'case')], ['First reply', 'Within 24 hours, from a person']],
    after: () => ['The deposit is safe while we check it. Held funds are never taken: they are credited or sent back. Your card and the rest of your balance work as normal.'], button: ['Open the case', '/account/cases'] },
  fund_tier_missed: { subject: (x) => `${v(x, 'net')} is on your card, ${v(x, 'tier')} is not bought yet`, pre: () => 'Your money stays on your card.', h: (x) => `${v(x, 'tier')} is not bought yet`,
    rows: (x) => [['On your card', v(x, 'net')], ['Tier', v(x, 'tier')]], after: (x) => [v(x, 'why'), 'Your money stays on your card, ready to use.'], button: ['See tiers', '/account/tier'] },
  fund_rate_moved: { subject: () => 'Your top-up needs a choice', pre: (x) => `The rate moved ${v(x, 'moved')}.`, h: () => 'Credit it, or send it back?', p: () => ['Your rate lock ran out before the transfer arrived, and the rate moved against you.'],
    rows: (x) => [['Rate moved', v(x, 'moved')], ["On your card at today's rate", v(x, 'net')]], after: () => ['Choose in your account or in the bot.'], button: ['Choose', '/account/topup'] },
  card_status: { subject: (x) => `Card ${v(x, 'card')} is ${v(x, 'status')}`, pre: (x) => changedBy(x), h: (x) => `Card ${v(x, 'card')} is ${v(x, 'status')}`,
    p: (x) => [changedBy(x), ...(v(x, 'who') === 'You' ? ['If this was not you, freeze your cards and message support.'] : [])], button: ['Open cards', '/account/cards'] },
  card_issued: { subject: (x) => `Your new card ${v(x, 'card')} is ready`, pre: (x) => `A ${v(x, 'kind')} card.`, h: () => 'Your new card is ready', rows: (x) => [['Card', v(x, 'card')], ['Kind', up(v(x, 'kind'))]],
    after: () => ['See its details in your account with your PIN. They are never sent by email or chat.'], button: ['Open cards', '/account/cards'] },
  card_shipping: { subject: (x) => `Card ${v(x, 'card')}: ${v(x, 'status')}`, pre: (x) => v(x, 'detail'), h: (x) => `Card ${v(x, 'card')}: ${v(x, 'status')}`, p: (x) => [v(x, 'detail', 'There is news about your card.')], button: ['Open cards', '/account/cards/physical'] },
  card_3ds: { subject: (x) => `Approve ${v(x, 'amount')} at ${v(x, 'merchant')}?`, pre: () => 'The check is waiting in the bot.', h: () => 'An online payment check is waiting',
    rows: (x) => [['Amount', v(x, 'amount')], ['Merchant', v(x, 'merchant')], ['Card', v(x, 'card')], ['Time left', `${v(x, 'minutes', '5')} minutes`]], after: () => ['Approve or decline it in the bot. If this was not you, tap Decline and freeze the card.'], button: ['Open your cards', '/account/cards'] },
  points_available: { subject: (x) => `${v(x, 'points')} points ready to use`, pre: (x) => `Worth ${v(x, 'value')}.`, h: (x) => `${v(x, 'points')} points are ready`, rows: (x) => [['Points', v(x, 'points')], ['Worth as card balance', v(x, 'value')]],
    after: () => ['They are worth more at the concierge.'], button: ['See rewards', '/account/rewards'] },
  points_redeemed: { subject: (x) => `Redeemed ${v(x, 'points')} points`, pre: (x) => `${v(x, 'value')} ${v(x, 'where')}.`, h: () => 'Points redeemed',
    rows: (x) => [['Points', v(x, 'points')], ['Value', v(x, 'value')], ['Used', up(v(x, 'where'))]], after: (x) => [redeemedNote(x)], button: ['See rewards', '/account/rewards'] },
  points_expiry: { subject: (x) => `Your points expire in ${v(x, 'days')} days`, pre: () => 'One card payment keeps them.', h: () => 'Keep your points', rows: (x) => [['Points', v(x, 'points')], ['Expire in', `${v(x, 'days')} days`]],
    after: () => ['The card has not been used in a long time. One card payment keeps every point.'], button: ['Open your account', '/account'] },
  points_hold: { subject: () => 'Your points are on review', pre: (x) => v(x, 'reason'), h: () => 'Your points are on review', p: (x) => [v(x, 'reason', 'We are checking recent activity.'), 'They are safe. A person tells you the outcome.'], button: ['Open your cases', '/account/cases'] },
  tier_up: { subject: (x) => `You are ${v(x, 'tier')} now`, pre: (x) => `${v(x, 'rate')} points per dollar.`, h: (x) => `Welcome to ${v(x, 'tier')}`, rows: (x) => [['Tier', v(x, 'tier')], ['Points per dollar', v(x, 'rate')]], button: ['See your tier', '/account/tier'] },
  tier_notice: { subject: (x) => `Your tier changes on ${v(x, 'date')}`, pre: () => 'Your points stay yours.', h: () => 'A tier change is coming',
    rows: (x) => [['Your tier now', v(x, 'tier')], ['Next tier', v(x, 'next')], ['Changes on', v(x, 'date')], [`Spend to keep ${v(x, 'tier')}`, v(x, 'needed')]], after: () => ['Your points are never touched by a tier change.'], button: ['See your tier', '/account/tier'] },
  tier_down: { subject: (x) => `You are ${v(x, 'tier')} now`, pre: () => 'All your points stay yours.', h: (x) => `You are ${v(x, 'tier')} now`, rows: (x) => [['Tier', v(x, 'tier')], ['Points per dollar', v(x, 'rate')]], after: () => ['Every point you have stays yours.'], button: ['See your tier', '/account/tier'] },
  tier_receipt: { subject: (x) => `Receipt: ${v(x, 'tier')} tier, ${v(x, 'amount')}`, pre: (x) => `Yours until ${v(x, 'until')}.`, h: (x) => `You bought ${v(x, 'tier')}`,
    rows: (x) => [['Tier', v(x, 'tier')], ['Paid from your balance', v(x, 'amount')], ['Paid on', v(x, 'date')], ['Yours until', v(x, 'until')], ['Balance', v(x, 'balance')]], after: () => ['It does not renew by itself. We remind you 30 days before it ends.'], button: ['See your tier', '/account/tier'] },
  tier_renewal: { subject: (x) => `Your ${v(x, 'tier')} tier ends in ${v(x, 'days')} days`, pre: () => 'It does not renew by itself.', h: (x) => `Your ${v(x, 'tier')} tier ends on ${v(x, 'date')}`,
    rows: (x) => [['Tier', v(x, 'tier')], ['Ends on', v(x, 'date')], ['Price to renew', v(x, 'price')], ['Or spend in 90 days', v(x, 'needed')]], after: () => ['Nothing is charged unless you renew. Your points stay yours either way.'], button: ['Choose', '/account/tier'] },
  card_security: { subject: () => 'Security notice from PiggyBank', pre: (x) => v(x, 'what'), h: () => 'A security change on your account', p: (x) => [v(x, 'what', 'Something changed on your account.'), 'If this was not you, freeze your cards in the bot with /freeze and message /support.'], button: ['Open security', '/account/security'] },
  sign_in_alert: { subject: () => 'New sign-in to your PiggyBank account', pre: (x) => [v(x, 'device'), v(x, 'country')].filter(Boolean).join(', '), h: () => 'New sign-in to your account',
    rows: (x) => [['Device', v(x, 'device', 'Not known')], ['Country', v(x, 'country', 'Not known')], ['When', v(x, 'time')]], after: () => ['If this was you, nothing more is needed. If it was not, open Security, sign out every session and freeze your cards.'], button: ['Check your sessions', '/account/security'], link: (x) => v(x, 'link') },
  case_update: { subject: (x) => `Case ${v(x, 'case')}: ${v(x, 'status')}`, pre: (x) => v(x, 'detail'), h: (x) => `Case ${v(x, 'case')}: ${v(x, 'status')}`, p: (x) => [v(x, 'detail', 'There is news on your case.')], button: ['Open the case', '/account/cases'] },
  referral_update: { subject: (x) => `Referral payout ${v(x, 'amount')}: ${v(x, 'status')}`, pre: (x) => v(x, 'detail'), h: (x) => `Your referral payout is ${v(x, 'status')}`,
    rows: (x) => [['Payout', v(x, 'amount')], ['Status', up(v(x, 'status'))]], after: (x) => [v(x, 'detail')], button: ['See your referrals', '/account/referral'] },
  referral_paid: { subject: (x) => `Referral payout: ${v(x, 'amount')} is on your card`, pre: () => 'Paid from the card spending of friends you invited.', h: (x) => `${v(x, 'amount')} from your referrals`,
    rows: (x) => [['Paid to your balance', v(x, 'amount')], ['Payments counted', v(x, 'count')], ['Balance', v(x, 'balance')]], button: ['See your referrals', '/account/referral'] },
  friend_joined: { subject: () => 'A friend joined with your link', pre: () => 'You earn a share when they pay with their card.', h: () => 'A friend joined with your link',
    rows: (x) => [['Friends so far', v(x, 'friends')], ['Your share of their spending', v(x, 'share')], ['Counts after they spend', v(x, 'active')]], after: () => ['We never show who joined. You see the count and what you earned.'], button: ['See your referrals', '/account/referral'] },
  account_merge_ask: { subject: () => 'Is this second account yours too?', pre: (x) => `Our team was asked to join it with ${v(x, 'other', 'another account')}.`, h: () => 'Are both accounts yours?',
    p: (x) => [`Our team was asked to join this account with ${v(x, 'other', 'another account')}. Nothing has changed yet.`, `Once they are joined, whoever signs in to ${v(x, 'other', 'the other account')} can use the balance, cards and points of this account. Say yes only when both are yours.`], rows: (x) => [['The other account', v(x, 'other')], ['Time to answer', '7 days']],
    after: () => ['If both are yours, confirm it on the Security page of this account, and then on the Security page of the other one.', 'If the other one is not yours, press No there. Nothing is joined then, and our team looks into it.', 'The first account shows you a code for the second one. Give it to nobody, also not to our team.'], button: ['Open Security', '/account/security'] },
  account_merged: { subject: () => 'Your two accounts are one now', pre: (x) => `${v(x, 'joined', 'The other account')} is now part of ${v(x, 'kept', 'your account')}.`, h: () => 'Your two accounts are one now',
    p: () => ['Your cards, balance, points and history are together. The other account no longer exists by itself, and its sign-ins have ended.'], rows: (x) => [['The account that stays', v(x, 'kept')], ['Joined to it', v(x, 'joined')], ['Balance now', v(x, 'balance')], ['Points now', v(x, 'points')]],
    after: () => ['Both addresses still sign you in, now to this one account, its balance and its cards. You can remove the second address on the Security page. News goes to the address of the account that stays.'], button: ['Open your account', '/account'] },
  physical_order: { subject: () => 'Your physical card is ordered', pre: (x) => v(x, 'detail'), h: () => 'Your physical card is ordered', p: (x) => [v(x, 'detail', 'We make it and send it. You hear from us at each step.'), 'Your address is sealed as soon as you send it, and deleted 90 days after delivery.'], button: ['Follow it', '/account/cards/physical'] },
  dispute_update: { subject: (x) => `Dispute for ${v(x, 'merchant')}: ${v(x, 'status')}`, pre: (x) => v(x, 'detail'), h: (x) => `Your dispute: ${v(x, 'status')}`,
    rows: (x) => [['Amount', v(x, 'amount')], ['Merchant', v(x, 'merchant')], ['Status', up(v(x, 'status'))], ['Fee', '$0.00']], after: (x) => [v(x, 'detail'), 'The money comes back only if the dispute is won.'], button: ['Follow it', '/account/cases'] },
  data_check: { subject: (x) => `Please check your details: ${v(x, 'what', 'your account')}`, pre: (x) => `${v(x, 'count', 'Some details')} to check.`, h: (x) => `${up(v(x, 'what', 'your account'))}: ${v(x, 'count', 'some details')} to check`,
    list: (x) => v(x, 'items').split('\n').map((l) => l.replace(/^[-*]\s+/, '').trim()).filter(Boolean), after: () => ['Open your account to fix them. A pop-up there shows each one.'], button: ['Open your account', '/account'] },
  account_welcome: { subject: () => 'Welcome to PiggyBank', pre: () => 'Your account is open. One step to your card.', h: () => 'Welcome. Your account is open.',
    p: () => ['Three steps, a few minutes:'], list: () => ['Accept the cardholder terms. Your first virtual card is made right after.', 'Top up with crypto. You see the exact amount that lands before you send.', 'Pay online with it.'],
    after: () => ['Link Telegram in your settings to get every update in the chat. We never ask for your PIN, your card number or a sign-in code.'], button: ['Open my account', '/account'] },
  card_unfinished: { subject: () => 'Your card is one step away', pre: () => 'Accept the terms and it is made.', h: () => 'Finish your card', p: () => ['You opened a PiggyBank account and stopped before the card was made. Accept the cardholder terms and your first virtual card is made right away.', 'Not for you any more? Do nothing. We do not remind you again.'],
    button: ['Finish my card', '/account'] },
  topup_unfinished: { subject: (x) => `Your top-up of ${v(x, 'amount')} is not finished`, pre: () => 'The price ran out and we have seen no payment.', h: () => 'Finish your top-up', rows: (x) => [['Top-up', v(x, 'amount')], ['Payment', 'Not seen yet']],
    after: () => ['The price you had has run out. Ask for a new one before you send anything.', 'Already sent it? Do not send it again. It shows in your account when the network confirms it. Still missing after an hour? Write to support.'], button: ['Get a new price', '/account/topup'] },
  concierge_question: { subject: (x) => `A question about ${v(x, 'offer')}`, pre: (x) => `${v(x, 'business')} needs your answer to send a price.`, h: (x) => `${v(x, 'business')} has a question`, rows: (x) => [['Your request', v(x, 'offer')], ['They ask', v(x, 'question')]],
    after: () => ['Answer on the concierge page. Never send a card number, a PIN or an identity document.'], button: ['Answer', '/account/concierge'] },
  concierge_question_reminder: { subject: (x) => `Your answer is still needed: ${v(x, 'offer')}`, pre: (x) => `${v(x, 'business')} waits for it.`, h: () => 'One answer, then your price', rows: (x) => [['Your request', v(x, 'offer')], ['They ask', v(x, 'question')]],
    after: () => ['Changed your mind? Cancel the request on the same page. This is the only reminder.'], button: ['Answer', '/account/concierge'] },
  concierge_closed: { subject: (x) => `Closed: ${v(x, 'offer')}`, pre: (x) => (v(x, 'why').endsWith('Nothing was charged.') ? 'Nothing was charged.' : 'This request is closed.'), h: (x) => `${v(x, 'offer')} is closed`, p: (x) => [up(v(x, 'why', 'This request is closed.')), 'You can start a new request from your account whenever you like.'], button: ['Open your requests', '/account/concierge'] },
  concierge_payment_problem: { subject: (x) => `Your payment for ${v(x, 'offer')} needs a look`, pre: () => 'The amount did not match the quote.', h: () => 'We found a payment that does not match', p: (x) => [`A payment for ${v(x, 'offer')} arrived, but its amount is not the exact amount in the quote, so the order is not paid yet.`, 'Our team is checking it and writes to you in your account. Do not send the payment again before you hear from us.'], button: ['Open your requests', '/account/concierge'] },
  rewards_terms_change: { subject: (x) => `Terms change on ${v(x, 'date')}`, pre: (x) => v(x, 'what'), h: (x) => `What changes on ${v(x, 'date')}`, p: (x) => [v(x, 'what')],
    rows: (x) => [['Now', v(x, 'old')], [`From ${v(x, 'date')}`, v(x, 'new')]], after: () => ['Points you already have stay yours. You can use them before or after that date.'], button: ['Read the points terms', '/rewards-terms'] },
  cards_status: { subject: (x) => `${v(x, 'count')} cards are ${v(x, 'status')}`, pre: (x) => changedBy(x), h: (x) => `${v(x, 'count')} cards are ${v(x, 'status')}`, p: (x) => [changedBy(x), 'If this was not you, message support now.'], button: ['Open cards', '/account/cards'] },
  leaderboard_prize: { subject: (x) => `You won ${v(x, 'amount')}`, pre: (x) => `Place ${v(x, 'place')} on the ${v(x, 'month')} leaderboard.`, h: (x) => `You won ${v(x, 'amount')}`,
    rows: (x) => [['Prize', v(x, 'amount')], ['Month', v(x, 'month')], ['Place', v(x, 'place')], ['Balance', v(x, 'balance')]], after: () => ['The prize from the referral leaderboard is on your card.'], button: ['Open Refer', '/account/referral'] },
  subscription_change: { subject: (x) => `${v(x, 'merchant')} went up to ${v(x, 'amount')}`, pre: (x) => `It was ${v(x, 'before')} last time.`, h: (x) => `${v(x, 'merchant')} went up`,
    rows: (x) => [['Merchant', v(x, 'merchant')], ['Now', v(x, 'amount')], ['Last time', v(x, 'before')]], after: () => ['You can block it for good in Subscriptions, in one tap.'], button: ['Open Subscriptions', '/account/subscriptions'] },
  vault_free: { subject: () => 'A Vault number is available', pre: () => 'You are on the waitlist.', h: () => 'A Vault number is available', p: () => ['A numbered Vault card is available and you are on the waitlist.', 'Pick your number on the tier page while it is available.'], button: ['Pick a number', '/account/tier'] },
  wallet_ready: { subject: () => 'Apple Pay and Google Pay are here', pre: () => 'Add your card to your phone.', h: () => 'Your card works with your phone', p: () => ['You asked us to tell you: your card works with Apple Pay and Google Pay now.', 'Open Cards to add it to your phone.'], button: ['Open cards', '/account/cards'] },
  monthly_statement: { subject: (x) => `Your ${v(x, 'month')} statement`, pre: (x) => `Closing balance ${v(x, 'closing')}.`, h: (x) => `Your ${v(x, 'month')} statement`,
    rows: (x) => [['Opening balance', v(x, 'opening')], ['Money in', v(x, 'money_in')], ['Money out', v(x, 'money_out')], ['Closing balance', v(x, 'closing')], ['Points earned', v(x, 'points')]],
    after: () => ['The full statement, as PDF and CSV, is under Payments.'], button: ['Open the statement', '/account/transactions'] }
};
const cut = (s: string, n: number): string => { const t = s.replace(/\s+/g, ' ').trim(); return t.length <= n ? t : `${t.slice(0, n - 3).replace(/\s+\S*$/, '')}...`; };
export const CARD_TEMPLATES: Record<string, (x: Vars) => Mail> = Object.fromEntries(Object.entries(S).map(([code, s]) => [code, (x: Vars): Mail => ({
  category: 'transactional', safe: true, subject: cut(s.subject(x), 88), preheader: cut(s.pre(x), 120),
  blocks: [{ h: s.h(x) }, ...(s.p?.(x) ?? []).filter(Boolean).map((p) => ({ p })), ...(s.rows ? [{ rows: s.rows(x) }] : []), ...(s.list ? [{ list: s.list(x) }] : []), ...(s.after?.(x) ?? []).filter(Boolean).map((p) => ({ p })),
    { button: { label: s.button[0], href: s.link?.(x) || s.button[1] } }]
})]));
