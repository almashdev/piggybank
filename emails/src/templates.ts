import { markTogether } from '@almash/kit/email';
import { signMailWords, type SignMailCode } from '@almash/kit/src/sign-docs/emails.ts';
import { type BrandFacts } from './brand.ts';
import { paragraphs, render, type Mail, type Rendered } from './layout.ts';
import { CARD_TEMPLATES } from './card.ts';
import { renderLicensee, type EmailBrand } from './licensee.ts';

// Every email this business sends, by code. emails/catalogue.json lists the same codes with who gets each and why;
// emails/check.mjs fails when the two differ or when a template leaves the brand theme.
export type Vars = Record<string, string | number | null | undefined | Array<DigestRow | [string, number]>>;
export interface DigestRow { title: string; url: string; note: string }
const v = (x: Vars, k: string, d = ''): string => (x[k] === null || x[k] === undefined || x[k] === '' ? d : String(x[k]));
const lines = (s: string): string[] => s.split('\n').map((l) => l.trim()).filter(Boolean);
const LICENCE_ROWS = (x: Vars): Array<[string, string]> => [['Invoice', v(x, 'number')], ['Business', v(x, 'business')], ['Period', v(x, 'period')], ['Send exactly', v(x, 'amount')], ['Network', v(x, 'network')], ['Due', v(x, 'due')]];
const INVESTOR = 'You get this because you have access to the PiggyBank investor portal.';
const LICENCE_NOTE = { p: 'The receiving address is on your business page. We never send an address by email, so a forged email cannot redirect your payment.' };

/** A PDF to sign (kit sign-docs): the kit's words. An email to this site is read by nobody, so questions go to the contact page. */
const signMail = (code: SignMailCode, why: string) => (x: Vars): Mail => {
  const w = signMailWords(code, { name: v(x, 'name', 'there'), number: v(x, 'number', 'your document'), title: v(x, 'title', 'A document'), due_on: v(x, 'due_on', 'the date on its page'), note: v(x, 'note', 'we changed our plans'), url: v(x, 'url', '/contact') });
  const staff = code === 'staff_document_signed', note = w.note?.replace(/Reply to this email\./, 'Write to us at piggybank.cards/contact.');
  return { category: staff ? 'staff' : 'transactional', subject: w.subject, preheader: w.preheader, ...(staff ? {} : { why }),
    blocks: [{ h: w.heading }, ...w.paragraphs.map((p) => ({ p })), { rows: w.rows }, ...(w.button ? [{ button: { label: w.button.label, href: w.button.url } }] : []), ...(note ? [{ p: note }] : []),
      ...(code === 'document_to_sign' || code === 'document_reminder' ? [{ p: 'We never ask for a card number, a PIN or a recovery phrase in a document.' }] : [])] };
};
const first = (x: Vars) => v(x, 'name', 'there').split(/\s+/)[0];
/** A summary of the team (app._staff_digests): the lines and numbers of this person's own roles, each line opens its own item. */
const digest = (x: Vars, subject: string, h: string, period = ''): Mail => {
  const rows = (Array.isArray(x.rows) ? x.rows : []) as DigestRow[], facts = (Array.isArray(x.facts) ? x.facts : []) as Array<[string, number]>, n = Number(x.count) || 0, more = n - rows.length;
  const waits = n === 0 ? 'Nothing waits for you.' : n === 1 ? '1 thing waits for you.' : `${n} things wait for you.`;
  return { category: 'staff', subject: `${subject}: ${waits.slice(0, -1).toLowerCase()}`, preheader: rows.length ? `First: ${rows[0]!.title}` : waits, why: 'You get this because you are on the PiggyBank team. Switch each summary on or off under My notifications.',
    blocks: [{ h }, ...(facts.length ? [{ p: `${period}:` }, { rows: facts.map(([k, c]): [string, string] => [k, String(c)]) }] : []), { p: waits },
      { links: rows.map((r) => ({ label: r.title.length > 100 ? `${r.title.slice(0, 97).trimEnd()}...` : r.title, href: r.url, note: r.note })) }, ...(more > 0 ? [{ p: `And ${more} more in the portal.` }] : []), { button: { label: 'Open my list', href: v(x, 'home', '/staff') } }] };
};
const SIGNER = 'You get this because PiggyBank sent you a document to sign.';

export const TEMPLATES: Record<string, (x: Vars) => Mail> = {
  lead_welcome: (x) => ({
    category: 'transactional', subject: 'We got your message', preheader: 'A person from PiggyBank will reply by email.', why: 'You get this because this address was entered in a form on our site.',
    blocks: [{ h: 'Thanks. We got your message.' },
      { p: 'A person on our team will reply to this address. Nothing else is needed from you right now.' },
      ...(v(x, 'bot_url') ? [{ p: 'Want an answer faster? Our team replies in Telegram first.' }, { button: { label: 'Open the bot', href: v(x, 'bot_url') } }] : []),
      { p: 'If you did not write to us, ignore this email. We will not write again.' }]
  }),
  game_prize: (x) => ({
    category: 'transactional', subject: `Your prize: ${v(x, 'prize')}`, preheader: 'Keep this code. Show it to our team to use your prize.', why: 'You get this because you won a prize in our game.',
    blocks: [{ h: `You won: ${v(x, 'prize')}` }, ...(v(x, 'detail') ? [{ p: v(x, 'detail') }] : []), { code: v(x, 'code') },
      { p: 'To use it, send this code to our team.' }, ...(v(x, 'bot_url') ? [{ button: { label: 'Send the code in Telegram', href: v(x, 'bot_url') } }] : [])]
  }),
  job_application_received: (x) => ({
    category: 'transactional', subject: `We got your application: ${v(x, 'title')}`, preheader: 'Thanks for applying to PiggyBank.', why: 'You get this because you applied for a role at PiggyBank.',
    blocks: [{ h: 'Thanks for applying.' }, { p: `We have your application for ${v(x, 'title')}. We read every one and reply by email.` },
      { button: { label: 'See open roles', href: '/careers' } }]
  }),
  cardholder_magic_link: (x) => ({
    category: 'transactional', safe: true, subject: 'Your PiggyBank sign-in link', preheader: 'This link works once, for 20 minutes.',
    blocks: [{ h: 'Sign in to your PiggyBank account' }, { p: 'Use the button below to sign in. The link works once and for 20 minutes.' }, { button: { label: 'Sign in', href: v(x, 'link') } },
      { p: 'If you did not ask for this, ignore this email. Nobody can sign in without the link.' }]
  }),
  cardholder_support_reply: (x) => ({
    category: 'transactional', safe: true, subject: 'A reply from PiggyBank support', preheader: v(x, 'body').replace(/\s+/g, ' ').slice(0, 90),
    blocks: [{ h: 'We replied to your message' }, { p: v(x, 'body') }, { button: { label: 'Open your account', href: '/account' } }]
  }),
  cardholder_security_notice: (x) => ({
    category: 'transactional', safe: true, subject: 'A change on your PiggyBank account', preheader: 'If this was you, nothing more is needed.',
    blocks: [{ h: 'A security change on your account' }, { p: v(x, 'what', 'A sign-in setting of your account was changed.') },
      // an address that no longer signs in gets no advice to sign in with it: that would open a new account
      { p: x.gone ? 'If this was you, nothing more is needed. If it was not, write to us at once from this address.' : 'If this was you, nothing more is needed. If it was not, sign in with the email link and write to support from your account page.' },
      { button: x.gone ? { label: 'Write to us', href: '/contact' } : { label: 'Open your account', href: '/account' } }]
  }),
  cardholder_email_change: (x) => ({
    category: 'transactional', safe: true, subject: 'Confirm your new email address', preheader: 'This link works once, for one hour.',
    blocks: [{ h: 'Confirm this address for your PiggyBank account' }, { p: 'Use the button below to make this your account email. The link works once and for one hour. For your safety the change then waits a day, and your old address can stop it.' },
      { button: { label: 'Confirm this address', href: v(x, 'link') } }, { p: 'If you did not ask for this, ignore this email. Nothing changes without the link.' }]
  }),
  cardholder_email_hold: (x) => ({
    category: 'transactional', safe: true, subject: 'Your PiggyBank email address is about to change', preheader: 'If this was not you, stop it now.',
    blocks: [{ h: 'Your email address is about to change' }, { rows: [['New address', v(x, 'to')], ['It changes on', v(x, 'when')], ['Until then', 'Money actions wait']] },
      { p: 'If this was you, nothing more is needed. If it was not, stop the change now. Every browser is then signed out.' }, { button: { label: 'Stop the change', href: v(x, 'link') } }]
  }),
  cardholder_pin_reset: (x) => ({
    category: 'transactional', safe: true, subject: 'Reset your PiggyBank PIN', preheader: 'This link works once, for 30 minutes.',
    blocks: [{ h: 'Choose a new PIN' }, { p: 'Use the button below in the browser where you are signed in. The link works once and for 30 minutes. After a new PIN, money actions wait for your safety.' },
      { button: { label: 'Choose a new PIN', href: v(x, 'link') } }, { p: 'If you did not ask for this, ignore this email. Your PIN stays as it is.' }]
  }),
  concierge_payment_extra: (x) => ({
    category: 'transactional', safe: true, subject: 'We received a payment we did not expect', preheader: 'Our team will put it right with you.',
    blocks: [{ h: 'We received a payment we did not expect' }, { p: `A payment for ${v(x, 'offer')} arrived, but ${v(x, 'why')}.` },
      { p: 'Our team was told and will put it right with you. There is no need to send anything else.' }, { button: { label: 'Open your requests', href: '/account/concierge' } }]
  }),
  concierge_quote_reminder: (x) => ({
    category: 'transactional', safe: true, subject: `Your price for ${v(x, 'offer')} runs out soon`, preheader: `About ${v(x, 'minutes')} minutes are left to pay.`,
    blocks: [{ h: 'Your quote runs out soon' }, { p: `About ${v(x, 'minutes')} minutes are left to pay for ${v(x, 'offer')}. After that the quote closes and you can ask again.` },
      { p: 'The amount and the receiving address are on your account page. We never send an address by email.' }, { button: { label: 'Open your requests', href: '/account/concierge' } }]
  }),
  business_request_waiting: (x) => ({
    category: 'transactional', safe: true, subject: `A request is waiting: ${v(x, 'offer')}`, preheader: 'A cardholder is waiting for your price.',
    blocks: [{ h: 'A cardholder is waiting for your answer' }, { p: `A request for ${v(x, 'offer')} at ${v(x, 'business')} has no answer yet. Send a price or decline it.` },
      { button: { label: 'Open your business page', href: '/account/business' } }]
  }),
  business_request_answered: (x) => ({
    category: 'transactional', safe: true, subject: `Answered: ${v(x, 'offer')}`, preheader: 'The cardholder answered your question.',
    blocks: [{ h: 'Your question has an answer' }, { p: `The cardholder answered your question about ${v(x, 'offer')} at ${v(x, 'business')}. Read it, then send a price or decline.` },
      { button: { label: 'Open your business page', href: '/account/business' } }]
  }),
  // To an address typed in the website chat: the team's answer, nothing the visitor typed.
  chat_reply: (x) => ({
    category: 'transactional', subject: 'Our answer to your chat', preheader: 'You left before we answered.', why: 'You get this because this address was left in the chat on our site.',
    blocks: [{ h: 'Here is our answer' }, ...v(x, 'reply').split(/\n{2,}/).filter(Boolean).map((p) => ({ p })), { p: 'To write back, open the chat again in the same browser. Your messages are still there.' }, { button: { label: 'Open the chat', href: '/#chat' } },
      { p: 'If you did not write to us, ignore this email.' }]
  }),
  // The team's answer to an email somebody sent us: it stands under their own email, and a reply comes back to the same conversation.
  mail_reply: (x) => ({
    category: 'transactional', subject: v(x, 'subject', 'Our answer to your email'), preheader: v(x, 'message').replace(/\s+/g, ' ').slice(0, 90), why: 'You get this because you wrote to us by email.',
    blocks: [{ h: 'Our answer' }, ...v(x, 'message').split(/\n{2,}/).filter(Boolean).map((p) => ({ p })), { p: 'To write back, reply to this email. Never send a card number, a PIN or a recovery phrase: we never ask for one.' }]
  }),
  // The answer to a contact form, and up to three short messages when nothing comes back. It points to the chat: whether a reply reaches us depends on the setup.
  lead_answer: (x) => ({
    category: 'transactional', subject: v(x, 'subject', 'Our answer to your question'), preheader: 'A short message from our team.', why: v(x, 'why', 'You get this because you wrote to us on our website.'), unsubscribeUrl: v(x, 'stop_link') || undefined, unsubscribeLabel: 'Stop these emails',
    blocks: [{ h: v(x, 'subject', 'Our answer to your question') }, ...v(x, 'message').split(/\n{2,}/).filter(Boolean).map((p) => ({ p })), { button: { label: 'Write to us in the chat', href: '/#chat' } },
      { p: 'Do you use Telegram? Open our bot at piggybank.cards/go/telegram and write there.' }]
  }),
  // One press of a person in the team, once for each lead.
  lead_follow_up: (x) => ({
    category: 'transactional', subject: 'Still thinking about the card?', preheader: 'One short question from our team.', why: 'You get this because you wrote to PiggyBank. It is sent once.', unsubscribeUrl: v(x, 'stop_link') || undefined, unsubscribeLabel: 'Stop these emails',
    blocks: [{ h: 'Still thinking about the card?' }, { p: `This is ${v(x, 'from', 'the team')} from PiggyBank. We talked a while ago and I have not heard from you. Is a question still open? Send it and I answer it myself.` },
      { button: { label: 'Ask a question', href: '/contact' } }, { p: 'If it is not for you, no reply is needed. I will not ask again.' }]
  }),
  form_finish: (x) => ({
    category: 'transactional', subject: 'Your form is one step away', preheader: 'You started it and did not send it.', why: 'You get this because this address was typed in a form on our site. It is sent once.', unsubscribeUrl: v(x, 'stop_link') || undefined, unsubscribeLabel: 'Stop these emails',
    blocks: [{ h: 'You were almost done' }, { p: `You started a form on our site and it was not sent. Finish it with the button below. Was something unclear? Write it in the form and ${v(x, 'from', 'our team')} helps you.` },
      { button: { label: 'Finish the form', href: v(x, 'path', '/contact') } }, { p: 'If this was not you, ignore this email. We will not write again.' }]
  }),
  partner_payout_sent: (x) => ({
    category: 'transactional', safe: true, subject: `Your referral payout: ${v(x, 'amount')}`, preheader: 'We sent it. Here is the reference.',
    blocks: [{ h: 'Your referral payout is sent' }, { rows: [['Amount', v(x, 'amount')], ['Reference', v(x, 'ref')]] }, { p: 'You can look the reference up on the network. It can take a while to show in your wallet.' },
      { button: { label: 'Write to us', href: '/contact' } }]
  }),
  review_request: (x) => ({
    category: 'transactional', safe: true, subject: `How was ${v(x, 'offer')}?`, preheader: 'Two minutes: stars and a few words.',
    blocks: [{ h: 'How did it go?' }, { p: `You paid for ${v(x, 'offer')} a few days ago. Tell other cardholders how it went: stars and a few words, in your own words.` },
      { p: 'Good or bad, we show reviews as they are written. A person reads each one first.' }, { button: { label: 'Write a review', href: '/account/concierge' } }]
  }),
  campaign_test: (x) => ({ ...TEMPLATES.marketing_campaign!(x), category: 'staff', subject: `Test: ${v(x, 'subject', 'campaign')}`.slice(0, 90) }),
  marketing_campaign: (x) => ({
    category: 'marketing', subject: v(x, 'subject', 'News from PiggyBank'), preheader: v(x, 'heading'),
    blocks: [{ h: v(x, 'heading') }, ...paragraphs(v(x, 'body')).slice(0, 12).map((p) => ({ p })),
      ...(v(x, 'promo_code') ? [{ p: 'Your code. Add it to a concierge request before the business sends its price:' }, { code: v(x, 'promo_code') }] : []),
      ...(v(x, 'button_label') && v(x, 'button_path') ? [{ button: { label: v(x, 'button_label'), href: v(x, 'button_path') } }] : [])]
  }),
  // A holiday (REQ-088): the words, and the points only when they were added. A day of remembrance has no button.
  holiday_greeting: (x) => ({
    category: 'marketing', subject: v(x, 'greeting', 'Happy holidays'), preheader: v(x, 'message').slice(0, 90),
    blocks: [{ h: v(x, 'greeting', 'Happy holidays') }, { p: v(x, 'hello', 'Hi there,') }, ...(v(x, 'message') ? [{ p: v(x, 'message') }] : []),
      ...(v(x, 'points') ? [{ p: `A small gift for you: ${v(x, 'points')}, already in your account.` }, { button: { label: 'See my points', href: '/account/rewards' } }, { p: `Points have no cash value except as the points terms say: ${v(x, 'terms')}` }]
        : v(x, 'solemn') ? [] : [{ button: { label: 'Open my account', href: '/account' } }])]
  }),
  concierge_quote: (x) => ({
    category: 'transactional', safe: true, subject: `Your price for ${v(x, 'offer')}`, preheader: 'Open your account to see where to send the payment.',
    blocks: [{ h: 'The business answered your request' }, { p: 'Send exactly this amount. The exact amount is how we match your payment.' },
      { rows: [['For', v(x, 'offer')], ['Send exactly', v(x, 'amount')], ['Network', v(x, 'network')]] },
      { p: 'The receiving address is on your account page. We never send an address by email, so a forged email cannot redirect your payment.' }, { button: { label: 'Open your requests', href: '/account/concierge' } }]
  }),
  concierge_paid: (x) => ({
    category: 'transactional', safe: true, subject: `Payment received: ${v(x, 'offer')}`, preheader: 'Your order is paid.',
    blocks: [{ h: 'Your payment arrived' }, { p: `We matched your payment for ${v(x, 'offer')}. The business has your order.` }, { button: { label: 'Open your requests', href: '/account/concierge' } }]
  }),
  interview_invite: (x) => ({
    category: 'transactional', subject: `Your interview with PiggyBank: ${v(x, 'when')}`, preheader: 'The time, the place and what to do next.',
    blocks: [{ h: `Hello ${v(x, 'name', 'there')}, we would like to meet you` }, { p: `Role: ${v(x, 'role')}. When: ${v(x, 'when')}. It takes about ${v(x, 'minutes')} minutes.` }, { p: `Where: ${v(x, 'place')}` },
      { p: 'The entry for your calendar is attached.' }, { p: 'If the time does not work for you, answer this email with two times that do. If you got an earlier email with another time, this one replaces it.' }]
  }),
  interview_reminder: (x) => ({
    category: 'transactional', subject: `Your interview with PiggyBank is soon: ${v(x, 'when')}`, preheader: 'The time and the place once more.',
    blocks: [{ h: `Hello ${v(x, 'name', 'there')}, we meet soon` }, { p: `Role: ${v(x, 'role')}. When: ${v(x, 'when')}. It takes about ${v(x, 'minutes')} minutes.` }, { p: `Where: ${v(x, 'place')}` },
      { p: 'If you cannot come, answer this email and we find another time.' }]
  }),
  interview_cancelled: (x) => ({
    category: 'transactional', subject: 'Your interview with PiggyBank is cancelled', preheader: 'The interview does not take place.',
    blocks: [{ h: `Hello ${v(x, 'name', 'there')}` }, { p: `The interview for ${v(x, 'role')} on ${v(x, 'when')} does not take place. If we plan a new time, you get a new email.` }, { p: 'Thank you for your interest in PiggyBank.' }]
  }),
  call_booked: (x) => ({
    category: 'transactional', subject: `Your call with PiggyBank: ${v(x, 'when')}`, preheader: 'The time, the link and how to move it.', why: 'You get this because this address booked a call on our licensing page.',
    blocks: [{ h: `Hello ${v(x, 'name', 'there')}, your call is booked` }, { p: `When: ${v(x, 'when')}. It takes about ${v(x, 'minutes')} minutes.` }, { p: `Where: ${v(x, 'place')}` },
      { p: 'We talk about the concierge licence for your business. The entry for your calendar is attached.' }, { button: { label: 'Move or cancel the call', href: v(x, 'link') } }]
  }),
  call_moved: (x) => ({
    category: 'transactional', subject: `New time for your call with PiggyBank: ${v(x, 'when')}`, preheader: 'This time replaces the earlier one.', why: 'You get this because this address booked a call on our licensing page.',
    blocks: [{ h: `Hello ${v(x, 'name', 'there')}, your call has a new time` }, { p: `When: ${v(x, 'when')}. It takes about ${v(x, 'minutes')} minutes.` }, { p: `Where: ${v(x, 'place')}` },
      { p: 'This time replaces the earlier one. The entry for your calendar is attached.' }, { button: { label: 'Move or cancel the call', href: v(x, 'link') } }]
  }),
  call_reminder: (x) => ({
    category: 'transactional', subject: `Your call with PiggyBank is soon: ${v(x, 'when')}`, preheader: 'The time and the link once more.', why: 'You get this because this address booked a call on our licensing page.',
    blocks: [{ h: `Hello ${v(x, 'name', 'there')}, we talk soon` }, { p: `When: ${v(x, 'when')}. It takes about ${v(x, 'minutes')} minutes.` }, { p: `Where: ${v(x, 'place')}` }, { button: { label: 'Move or cancel the call', href: v(x, 'link') } }]
  }),
  call_cancelled: (x) => ({
    category: 'transactional', subject: 'Your call with PiggyBank is cancelled', preheader: 'The call does not take place.', why: 'You get this because this address booked a call on our licensing page.',
    blocks: [{ h: `Hello ${v(x, 'name', 'there')}` }, { p: `The call on ${v(x, 'when')} does not take place.` }, { p: 'Do you still want to talk? Choose another time on our licensing page.' }, { button: { label: 'Choose another time', href: '/licensing' } }]
  }),
  sign_request: (x) => ({
    category: 'transactional', subject: `Please read and sign: ${v(x, 'title')}`, preheader: 'Read the document and sign it on our site.',
    blocks: [{ h: `Hello ${v(x, 'name', 'there')}, a document is ready for you` }, { p: `${v(x, 'title')}. Read it in full, then type your name to sign. The link is yours alone and works for 14 days.` }, { button: { label: 'Read and sign', href: v(x, 'link') } },
      { p: 'We never ask for a card number, a PIN or a recovery phrase in a document. If you did not expect this email, tell us before you open the link.' }]
  }),
  document_to_sign: signMail('document_to_sign', SIGNER),
  document_reminder: signMail('document_reminder', SIGNER),
  document_signed: signMail('document_signed', 'You get this because you signed a document of PiggyBank.'),
  document_withdrawn: signMail('document_withdrawn', 'You get this because you signed a document of PiggyBank.'),
  staff_document_signed: signMail('staff_document_signed', ''),
  // A holiday, to the team (0156): a short word of thanks, no button.
  staff_holiday_greeting: (x) => ({
    category: 'staff', subject: v(x, 'greeting', 'Happy holidays'), preheader: 'Thank you for your work.',
    blocks: [{ h: v(x, 'greeting', 'Happy holidays') }, { p: `Hi ${v(x, 'name', 'there')},` }, { p: 'Thank you for everything you do for PiggyBank and the people who use it. We wish you a good day with the people who matter to you.' }, { p: 'From all of us at PiggyBank.' }]
  }),
  staff_invite: (x) => ({
    category: 'staff', subject: 'Your PiggyBank team sign-in', preheader: 'Set up your sign-in and your authenticator app.',
    blocks: [{ h: `Welcome to the team, ${v(x, 'name', 'there')}.` }, { p: 'Your first password comes from the person who invited you, never by email. Sign in, then scan the code with an authenticator app and save your recovery codes.' },
      { button: { label: 'Sign in', href: '/sign-in' } }]
  }),
  staff_digest_morning: (x) => digest(x, 'Your morning at PiggyBank', `Good morning, ${first(x)}.`),
  staff_digest_evening: (x) => digest(x, 'Your day at PiggyBank', `Your day, ${first(x)}.`, 'Today'),
  staff_digest_weekly: (x) => digest(x, 'Your week at PiggyBank', `Your week, ${first(x)}.`, 'The last 7 days'),
  staff_site_alert: (x) => ({
    category: 'staff', subject: 'PiggyBank needs attention', preheader: v(x, 'note', 'Something on the site is stuck.'),
    blocks: [{ h: 'Something on the site is stuck' }, { p: v(x, 'note', 'The health check found a problem.') }, { button: { label: 'Open the health page', href: '/admin/health' } }]
  }),
  staff_site_recovered: () => ({
    category: 'staff', subject: 'PiggyBank is healthy again', preheader: 'The health check passes again.',
    blocks: [{ h: 'All clear' }, { p: 'The health check passes again. Nothing more to do.' }, { button: { label: 'Open the health page', href: '/admin/health' } }]
  }),
  cardholder_digest: (x) => ({
    category: 'transactional', safe: true, subject: `Your PiggyBank updates: ${v(x, 'count')} new`, preheader: 'The updates you chose to receive in one email.',
    blocks: [{ h: v(x, 'count') === '1' ? '1 new update' : `${v(x, 'count')} new updates` }, ...(v(x, 'titles') ? [{ list: lines(v(x, 'titles')) }] : [{ p: 'Open your account to read them.' }]), { p: 'You chose a digest. Security notices, prices and payments always reach you straight away.' },
      { button: { label: 'Open your updates', href: '/account/updates' } }]
  }),
  staff_ledger_statement: (x) => ({
    category: 'staff', subject: `Books for ${v(x, 'month')}: ready to review`, preheader: 'The month has ended. Review it, then close it.',
    blocks: [{ h: `${v(x, 'month')} is ready to review` }, { rows: [['Revenue', v(x, 'revenue')], ['Expenses', v(x, 'expenses')], ['Net', v(x, 'net')], ['Currency', v(x, 'currency', 'CAD')]] },
      { p: 'Look over the GST/HST return and what is owed to partners, then close the month so it cannot change.' }, { button: { label: 'Open Accounting', href: '/admin/accounting' } }]
  }),
  staff_alert: (x) => ({
    category: 'staff', subject: v(x, 'title', 'Something needs the team').slice(0, 88), preheader: v(x, 'detail', 'Open it in the portal.').slice(0, 120),
    blocks: [{ h: v(x, 'title', 'Something needs the team') }, { p: v(x, 'detail', 'Open it in the portal for the details.') }, { p: 'It is also on your to-do list, as a push notice, and in the bot if your Telegram is linked.' },
      { button: { label: 'Open it', href: /^\/[a-z0-9/?=&_.-]*$/.test(v(x, 'link')) ? v(x, 'link') : '/staff/todos' } }]
  }),
  staff_job_failed: (x) => ({
    category: 'staff', subject: `A background job failed: ${v(x, 'job')}`, preheader: 'It will run again on the next minute.',
    blocks: [{ h: `The job "${v(x, 'job')}" failed` }, { p: v(x, 'error', 'No detail was recorded.') }, { p: 'It runs again on the next minute. You get one email per failure, not one per minute.' },
      { button: { label: 'Open the health page', href: '/admin/health' } }]
  }),
  // The Admin's daily email (migration 0042): the staff emails held back since the last one, one line per kind.
  admin_digest: (x) => ({
    category: 'staff', subject: `Your PiggyBank daily summary: ${v(x, 'count', '0')} ${Number(v(x, 'count', '0')) === 1 ? 'update' : 'updates'}`, preheader: 'Nothing here needed you at once.',
    blocks: [{ h: 'Your daily summary' }, { p: `${v(x, 'name') ? `Hi ${v(x, 'name').split(/\s+/)[0]}, ` : ''}${v(x, 'count', '0')} ${Number(v(x, 'count', '0')) === 1 ? 'update' : 'updates'} since the last summary. Nothing here needed you at once.` },
      { list: lines(v(x, 'lines')) }, { p: 'Choose which emails come at once under Settings, Emails to you.' },
      { button: { label: 'Open the Admin portal', href: '/admin' } }]
  }),
  // Licence invoices of a business that licenses the concierge.
  licence_invoice: (x) => ({
    category: 'transactional', safe: true, subject: `Licence invoice ${v(x, 'number')} for ${v(x, 'period')}`, preheader: `Due ${v(x, 'due')}.`,
    blocks: [{ h: 'Your licence invoice' }, { rows: LICENCE_ROWS(x) }, LICENCE_NOTE, { button: { label: 'Pay the invoice', href: '/account/business' } }]
  }),
  invoice_sent: (x) => ({
    category: 'transactional', subject: `Invoice ${v(x, 'number')}: ${v(x, 'amount')} due ${v(x, 'due')}`, preheader: 'The PDF is attached. The page shows how to pay.', why: 'You get this because PiggyBank made an invoice for you.',
    blocks: [{ h: `Invoice ${v(x, 'number')}` }, { rows: [['For', v(x, 'buyer')], ['To pay', v(x, 'amount')], ['Due', v(x, 'due')]] }, { p: 'The invoice is attached as a PDF. Its page shows how to pay and when your payment has arrived.' },
      { button: { label: 'Open the invoice', href: v(x, 'page', '/contact') } }, { p: 'We never send a wallet address by email. If an email asks you to pay to one, do not pay and write to us.' }]
  }),
  licence_due: (x) => ({
    category: 'transactional', safe: true, subject: `Licence invoice ${v(x, 'number')} is due ${v(x, 'due')}`, preheader: 'A short reminder.',
    blocks: [{ h: `Your licence invoice is due ${v(x, 'due')}` }, { rows: LICENCE_ROWS(x) }, LICENCE_NOTE, { p: 'Already sent it? It shows as paid when the network confirms it.' }, { button: { label: 'Pay the invoice', href: '/account/business' } }]
  }),
  licence_overdue: (x) => ({
    category: 'transactional', safe: true, subject: `Licence invoice ${v(x, 'number')} is overdue`, preheader: `It was due ${v(x, 'due')}.`,
    blocks: [{ h: 'Your licence invoice is overdue' }, { rows: LICENCE_ROWS(x) }, LICENCE_NOTE, { p: 'Something wrong with the invoice? Reply to this email and a person looks at it with you.' }, { button: { label: 'Pay the invoice', href: '/account/business' } }]
  }),
  licence_paid: (x) => ({
    category: 'transactional', safe: true, subject: `Paid: licence invoice ${v(x, 'number')}`, preheader: 'Thank you. Nothing more is needed.',
    blocks: [{ h: 'Your licence invoice is paid' }, { rows: [['Invoice', v(x, 'number')], ['Business', v(x, 'business')], ['Period', v(x, 'period')], ['Paid', v(x, 'amount')], ['Network', v(x, 'network')]] }, { button: { label: 'Open your business page', href: '/account/business' } }]
  }),
  applicant_result: (x) => {
    const yes = v(x, 'result') === 'interview' || v(x, 'result') === 'offer', title = v(x, 'title', 'the role');
    return {
      category: 'transactional', subject: `Your application: ${title}`, preheader: yes ? 'We would like to talk with you.' : 'Our answer, and thank you.', why: 'You get this because you applied for a role at PiggyBank.',
      blocks: [{ h: `${v(x, 'name') ? `${v(x, 'name')}, ` : ''}${yes ? 'we would like to talk with you' : 'thank you for applying'}` },
        { p: v(x, 'result') === 'offer' ? `We would like to offer you the role: ${title}. A person writes to you at this address with the details.` : yes ? `We read your application for ${title} and want to meet you. A person writes to you at this address to agree on a time.`
          : `We read your application for ${title} and chose another person this time. We keep your application for a year at most. You are welcome to apply again.` },
        ...(yes ? [{ p: 'We never ask an applicant for money, a card or a wallet.' }] : [{ button: { label: 'See open roles', href: '/careers' } }])]
    };
  },
  // Status page updates by email: only to people who asked for them and confirmed the address.
  status_confirm: (x) => ({
    category: 'transactional', subject: 'Confirm status updates by email', preheader: 'One tap, then you hear about incidents.', why: 'You get this because this address was entered on our status page.',
    blocks: [{ h: 'Confirm status updates' }, { p: 'Tap the button to get an email when we report an incident and when it is fixed. The link works for 2 days.' }, { button: { label: 'Confirm', href: v(x, 'link') } }, { p: 'If you did not ask for this, ignore this email. We will not write again.' }]
  }),
  status_incident: (x) => ({
    category: 'transactional', subject: `Status: ${v(x, 'title')}`.slice(0, 88), preheader: v(x, 'state'), why: 'You get this because you asked for status updates by email.', unsubscribeUrl: v(x, 'stop_link') || undefined, unsubscribeLabel: 'Stop these emails',
    blocks: [{ h: v(x, 'title') }, { rows: [['Now', v(x, 'state')], ['Affects', v(x, 'component')], ['When', v(x, 'at')]] }, { p: v(x, 'body') }, { button: { label: 'Open the status page', href: '/status' } }]
  }),
  // Account deletion: asked, stopped, done.
  account_deletion_asked: (x) => ({
    category: 'transactional', safe: true, subject: `Your account will be deleted on ${v(x, 'date')}`, preheader: `You can stop it until ${v(x, 'date')}.`,
    blocks: [{ h: 'We got your request to delete your account' }, { rows: [['Deleted on', v(x, 'date')], ['Until then', 'You can stop it']] }, { p: 'On that date your cards end and your personal details are erased for good: your email, your Telegram link, messages, addresses, devices and wallet addresses.' },
      { p: 'We keep only the money records we must keep, without your name or contact details.' }, { button: { label: 'Stop the deletion', href: '/account/delete' } }, { p: 'If you did not ask for this, stop it now and message support.' }]
  }),
  account_deletion_cancelled: () => ({
    category: 'transactional', safe: true, subject: 'Your account stays open', preheader: 'The deletion is stopped.',
    blocks: [{ h: 'Your account stays open' }, { p: 'The deletion is stopped. Nothing was erased, and your card, your balance and your points are as they were.' }, { button: { label: 'Open your account', href: '/account' } }]
  }),
  account_deletion_done: () => ({
    category: 'transactional', subject: 'Your PiggyBank account is deleted', preheader: 'Your personal details are erased.', why: 'You get this once, because you asked us to delete your account.',
    blocks: [{ h: 'Your account is deleted' }, { p: 'Your personal details are erased, and your cards are closed. This is the last email from us: we removed this address too.' }, { p: 'We kept only the money records we must keep. They hold no name, no email and no Telegram link.' }, { p: 'You can open a new account at any time.' }]
  }),
  // The investor portal (src/server/investor.ts renders the kit's three emails with these).
  investor_sign_in: (x) => ({
    category: 'transactional', subject: 'Your sign-in link for the PiggyBank investor portal', preheader: 'The link works once, for 30 minutes.', why: INVESTOR,
    blocks: [{ h: 'Sign in to your investor portal' }, { p: 'Use the button to sign in. The link works once and for 30 minutes.' }, { button: { label: 'Sign in', href: v(x, 'link') } }, { p: 'If you did not ask for it, ignore this email. Nobody can sign in without the link.' }]
  }),
  investor_invite: (x) => ({
    category: 'transactional', subject: 'Your PiggyBank investor portal is ready', preheader: 'Your documents and updates in one place.', why: INVESTOR,
    blocks: [{ h: 'Your investor portal is ready' }, { p: `Hello ${v(x, 'name', 'there')}, your portal has these documents, and we email you when one is added or updated:` }, { list: ['The business plan', 'The financial forecast', 'The pitch deck and the feature decks', 'What each release added'] },
      { button: { label: 'Open my portal', href: v(x, 'link') } }, { p: 'The button signs you in. It works once, for 3 days. After that, ask for a new link on the sign-in page.' }]
  }),
  investor_document_updated: (x) => ({
    category: 'transactional', subject: `${v(x, 'version') === '1' ? 'New document' : 'New version'}: ${v(x, 'title')}`.slice(0, 88), preheader: `${v(x, 'section')}, version ${v(x, 'version')}.`, why: INVESTOR,
    blocks: [{ h: `${v(x, 'version') === '1' ? 'New document' : 'New version'}: ${v(x, 'title')}` }, { rows: [['Document', v(x, 'title')], ['Section', v(x, 'section')], ['Version', v(x, 'version')], ['Updated', v(x, 'date')]] },
      { button: { label: 'Open the document', href: v(x, 'link') } }, { p: 'Documents open through a private link that works for 5 minutes.' }]
  })
};

Object.assign(TEMPLATES, CARD_TEMPLATES);

/** Emails that go on their own beside the kinds the kit already keeps apart (sign-in, money, papers, late, safety,
 *  summaries, marketing): a change of address, an alarm, and an answer that stands under the person's own email. */
export const GO_ALONE: readonly string[] = ['cardholder_email_change', 'staff_alert', 'mail_reply'];
/** Emails to one person that are due in the same minute go as one (kit email/combine). */
export function renderEmail(code: string, vars: Vars, facts: BrandFacts = {}, unsubscribeUrl?: string, brand?: EmailBrand | null): Rendered & { category: Mail['category'] } {
  const t = TEMPLATES[code];
  if (!t) throw new Error(`unknown email code: ${code}`);
  const m = t(vars);
  const r = brand ? renderLicensee(m, brand) : render({ ...m, unsubscribeUrl: m.category === 'marketing' ? unsubscribeUrl : m.unsubscribeUrl }, facts);
  // an email with its own stop link goes alone
  return { ...r, html: m.unsubscribeUrl ? r.html : markTogether(r.html, code, m.category, GO_ALONE), category: m.category };
}
