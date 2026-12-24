import { BRAND, type BrandFacts } from './brand.ts';
import { render, type Mail, type Rendered } from './layout.ts';
import { CARD_TEMPLATES } from './card.ts';
import { HOLDER_TEMPLATES } from './holder.ts';
import { renderLicensee, type EmailBrand } from './licensee.ts';

// Every email this business sends, by code. emails/catalogue.json lists the same codes with who gets each and why;
// emails/check.mjs fails when the two differ or when a template leaves the brand theme.
export type Vars = Record<string, string | number | null | undefined>;
const v = (x: Vars, k: string, d = ''): string => (x[k] === null || x[k] === undefined || x[k] === '' ? d : String(x[k]));

export const TEMPLATES: Record<string, (x: Vars) => Mail> = {
  lead_welcome: (x) => ({
    category: 'transactional', subject: 'We got your message', preheader: 'A person from PiggyBank will reply by email.',
    blocks: [{ h: `Thanks${v(x, 'name') ? `, ${v(x, 'name')}` : ''}. We got your message.` },
      { p: 'A person on our team will reply to this address. Nothing else is needed from you right now.' },
      ...(v(x, 'bot_url') ? [{ p: 'Want an answer faster? Our team replies in Telegram first.' }, { button: { label: 'Open the bot', href: v(x, 'bot_url') } }] : []),
      { p: 'If you did not write to us, ignore this email. We will not write again.' }]
  }),
  game_prize: (x) => ({
    category: 'transactional', subject: `Your prize: ${v(x, 'prize')}`, preheader: 'Keep this code. Show it to our team to use your prize.',
    blocks: [{ h: `You won: ${v(x, 'prize')}` }, ...(v(x, 'detail') ? [{ p: v(x, 'detail') }] : []), { code: v(x, 'code') },
      { p: 'To use it, send this code to our team.' }, ...(v(x, 'bot_url') ? [{ button: { label: 'Send the code in Telegram', href: v(x, 'bot_url') } }] : [])]
  }),
  job_application_received: (x) => ({
    category: 'transactional', subject: `We got your application: ${v(x, 'title')}`, preheader: 'Thanks for applying to PiggyBank.',
    blocks: [{ h: `Thanks for applying${v(x, 'name') ? `, ${v(x, 'name')}` : ''}.` }, { p: `We have your application for ${v(x, 'title')}. We read every one and reply by email.` },
      { button: { label: 'See open roles', href: `${BRAND.site}/careers` } }]
  }),
  cardholder_magic_link: (x) => ({
    category: 'transactional', subject: 'Your PiggyBank sign-in link', preheader: 'This link works once, for 20 minutes.',
    blocks: [{ h: 'Sign in to your PiggyBank account' }, { p: 'Use the button below to sign in. The link works once and for 20 minutes.' }, { button: { label: 'Sign in', href: v(x, 'link') } },
      { p: 'If you did not ask for this, ignore this email. Nobody can sign in without the link.' }]
  }),
  cardholder_support_reply: (x) => ({
    category: 'transactional', subject: 'A reply from PiggyBank support', preheader: v(x, 'body').slice(0, 90),
    blocks: [{ h: 'We replied to your message' }, { p: v(x, 'body') }, { button: { label: 'Open your account', href: `${BRAND.site}/account` } }]
  }),
  cardholder_security_notice: (x) => ({
    category: 'transactional', subject: 'A change on your PiggyBank account', preheader: 'If this was you, nothing more is needed.',
    blocks: [{ h: 'A security change on your account' }, { p: v(x, 'what', 'A sign-in setting of your account was changed.') },
      { p: 'If this was you, nothing more is needed. If it was not, sign in with the email link and write to support from your account page.' }, { button: { label: 'Open your account', href: `${BRAND.site}/account` } }]
  }),
  cardholder_email_change: (x) => ({
    category: 'transactional', subject: 'Confirm your new email address', preheader: 'This link works once, for one hour.',
    blocks: [{ h: 'Confirm this address for your PiggyBank account' }, { p: 'Use the button below to make this your account email. The link works once and for one hour. For your safety the change then waits a day, and your old address can stop it.' },
      { button: { label: 'Confirm this address', href: v(x, 'link') } }, { p: 'If you did not ask for this, ignore this email. Nothing changes without the link.' }]
  }),
  cardholder_email_hold: (x) => ({
    category: 'transactional', subject: 'Your PiggyBank email address is about to change', preheader: 'If this was not you, stop it now.',
    blocks: [{ h: 'Your email address is about to change' }, { p: `Your account moves to ${v(x, 'to')} on ${v(x, 'when')}. Money actions wait until then.` },
      { p: 'If this was you, nothing more is needed. If it was not, stop the change now. Every browser is then signed out.' }, { button: { label: 'Stop the change', href: v(x, 'link') } }]
  }),
  cardholder_pin_reset: (x) => ({
    category: 'transactional', subject: 'Reset your PiggyBank PIN', preheader: 'This link works once, for 30 minutes.',
    blocks: [{ h: 'Choose a new PIN' }, { p: 'Use the button below in the browser where you are signed in. The link works once and for 30 minutes. After a new PIN, money actions wait for your safety.' },
      { button: { label: 'Choose a new PIN', href: v(x, 'link') } }, { p: 'If you did not ask for this, ignore this email. Your PIN stays as it is.' }]
  }),
  concierge_payment_extra: (x) => ({
    category: 'transactional', subject: 'We received a payment we did not expect', preheader: 'Our team will put it right with you.',
    blocks: [{ h: 'We received a payment we did not expect' }, { p: `A payment for ${v(x, 'offer')} arrived, but ${v(x, 'why')}.` },
      { p: 'Our team was told and will put it right with you. There is no need to send anything else.' }, { button: { label: 'Open your requests', href: `${BRAND.site}/account/concierge` } }]
  }),
  concierge_quote_reminder: (x) => ({
    category: 'transactional', subject: `Your price for ${v(x, 'offer')} runs out soon`, preheader: `About ${v(x, 'minutes')} minutes are left to pay.`,
    blocks: [{ h: 'Your quote runs out soon' }, { p: `About ${v(x, 'minutes')} minutes are left to pay for ${v(x, 'offer')}. After that the quote closes and you can ask again.` },
      { p: 'The amount and the receiving address are on your account page. We never send an address by email.' }, { button: { label: 'Open your requests', href: `${BRAND.site}/account/concierge` } }]
  }),
  business_request_waiting: (x) => ({
    category: 'transactional', subject: `A request is waiting: ${v(x, 'offer')}`, preheader: 'A cardholder is waiting for your price.',
    blocks: [{ h: 'A cardholder is waiting for your answer' }, { p: `A request for ${v(x, 'offer')} at ${v(x, 'business')} has no answer yet. Send a price or decline it.` },
      { button: { label: 'Open your business page', href: `${BRAND.site}/account/business` } }]
  }),
  review_request: (x) => ({
    category: 'transactional', subject: `How was ${v(x, 'offer')}?`, preheader: 'Two minutes: stars and a few words.',
    blocks: [{ h: 'How did it go?' }, { p: `You paid for ${v(x, 'offer')} a few days ago. Tell other cardholders how it went: stars and a few words, in your own words.` },
      { p: 'Good or bad, we show reviews as they are written. A person reads each one first.' }, { button: { label: 'Write a review', href: `${BRAND.site}/account/concierge` } }]
  }),
  licence_invoice: (x) => ({
    category: 'transactional', subject: `Licence invoice ${v(x, 'number')} for ${v(x, 'period')}`, preheader: `${v(x, 'amount')} on ${v(x, 'network')}.`,
    blocks: [{ h: `Your licence invoice for ${v(x, 'period')}` }, { p: `${v(x, 'business')}: send exactly ${v(x, 'amount')} on ${v(x, 'network')}. The exact amount is how we match your payment.` },
      { p: 'The receiving address is on your business page. We never send an address by email.' }, { button: { label: 'Open your business page', href: `${BRAND.site}/account/business` } }]
  }),
  licence_paid: (x) => ({
    category: 'transactional', subject: `Licence invoice ${v(x, 'number')} is paid`, preheader: 'We matched your payment.',
    blocks: [{ h: 'Your payment arrived' }, { p: `Licence invoice ${v(x, 'number')} is paid. Nothing else is needed from you.` }, { button: { label: 'Open your business page', href: `${BRAND.site}/account/business` } }]
  }),
  campaign_test: (x) => ({ ...TEMPLATES.marketing_campaign!(x), category: 'staff', subject: `Test: ${v(x, 'subject', 'campaign')}`.slice(0, 90) }),
  marketing_campaign: (x) => ({
    category: 'marketing', subject: v(x, 'subject', 'News from PiggyBank'), preheader: v(x, 'heading'),
    blocks: [{ h: v(x, 'heading') }, ...v(x, 'body').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).slice(0, 12).map((p) => ({ p })),
      ...(v(x, 'promo_code') ? [{ p: 'Your code. Add it to a concierge request before the business sends its price:' }, { code: v(x, 'promo_code') }] : []),
      ...(v(x, 'button_label') && v(x, 'button_path') ? [{ button: { label: v(x, 'button_label'), href: `${BRAND.site}${v(x, 'button_path')}` } }] : [])]
  }),
  concierge_quote: (x) => ({
    category: 'transactional', subject: `Your price for ${v(x, 'offer')}`, preheader: 'Open your account to see where to send the payment.',
    blocks: [{ h: 'The business answered your request' }, { p: `${v(x, 'offer')}: send exactly ${v(x, 'amount')} on ${v(x, 'network')}. The exact amount is how we match your payment.` },
      { p: 'The receiving address is on your account page. We never send an address by email, so a forged email cannot redirect your payment.' }, { button: { label: 'Open your requests', href: `${BRAND.site}/account/concierge` } }]
  }),
  concierge_paid: (x) => ({
    category: 'transactional', subject: `Payment received: ${v(x, 'offer')}`, preheader: 'Your order is paid.',
    blocks: [{ h: 'Your payment arrived' }, { p: `We matched your payment for ${v(x, 'offer')}. The business has your order.` }, { button: { label: 'Open your requests', href: `${BRAND.site}/account/concierge` } }]
  }),
  interview_invite: (x) => ({
    category: 'transactional', subject: `Your interview with PiggyBank: ${v(x, 'when')}`, preheader: 'The time, the place and what to do next.',
    blocks: [{ h: `Hello ${v(x, 'name', 'there')}, we would like to meet you` }, { p: `Role: ${v(x, 'role')}. When: ${v(x, 'when')}. It takes about ${v(x, 'minutes')} minutes.` }, { p: `Where: ${v(x, 'place')}` },
      { p: 'If the time does not work for you, answer this email with two times that do. If you got an earlier email with another time, this one replaces it.' }]
  }),
  interview_cancelled: (x) => ({
    category: 'transactional', subject: 'Your interview with PiggyBank is cancelled', preheader: 'The interview does not take place.',
    blocks: [{ h: `Hello ${v(x, 'name', 'there')}` }, { p: `The interview for ${v(x, 'role')} on ${v(x, 'when')} does not take place. If we plan a new time, you get a new email.` }, { p: 'Thank you for your interest in PiggyBank.' }]
  }),
  sign_request: (x) => ({
    category: 'transactional', subject: `Please read and sign: ${v(x, 'title')}`, preheader: 'Read the document and sign it on our site.',
    blocks: [{ h: `Hello ${v(x, 'name', 'there')}, a document is ready for you` }, { p: `${v(x, 'title')}. Read it in full, then type your name to sign. The link is yours alone and works for 14 days.` }, { button: { label: 'Read and sign', href: v(x, 'link') } },
      { p: 'We never ask for a card number, a PIN or a recovery phrase in a document. If you did not expect this email, tell us before you open the link.' }]
  }),
  staff_invite: (x) => ({
    category: 'staff', subject: 'Your PiggyBank team sign-in', preheader: 'Set up your sign-in and your authenticator app.',
    blocks: [{ h: `Welcome to the team, ${v(x, 'name', 'there')}.` }, { p: 'Your first password comes from the person who invited you, never by email. Sign in, then scan the code with an authenticator app and save your recovery codes.' },
      { button: { label: 'Sign in', href: `${BRAND.site}/sign-in` } }]
  }),
  staff_daily_digest: (x) => ({
    category: 'staff', subject: 'PiggyBank today: what is open', preheader: `${v(x, 'todos', '0')} to-dos, ${v(x, 'support', '0')} cardholders waiting.`,
    blocks: [{ h: 'What is open today' }, { p: `To-dos: ${v(x, 'todos', '0')}. Leads without an owner: ${v(x, 'leads', '0')}. Cardholders waiting for a reply: ${v(x, 'support', '0')}. Concierge requests without a price: ${v(x, 'requests', '0')}.` },
      { button: { label: 'Open the portal', href: `${BRAND.site}/staff` } }]
  }),
  staff_site_alert: (x) => ({
    category: 'staff', subject: 'PiggyBank needs attention', preheader: v(x, 'note', 'Something on the site is stuck.'),
    blocks: [{ h: 'Something on the site is stuck' }, { p: v(x, 'note', 'The health check found a problem.') }, { button: { label: 'Open the health page', href: `${BRAND.site}/admin/health` } }]
  }),
  staff_site_recovered: () => ({
    category: 'staff', subject: 'PiggyBank is healthy again', preheader: 'The health check passes again.',
    blocks: [{ h: 'All clear' }, { p: 'The health check passes again. Nothing more to do.' }, { button: { label: 'Open the health page', href: `${BRAND.site}/admin/health` } }]
  }),
  cardholder_digest: (x) => ({
    category: 'transactional', subject: `Your PiggyBank updates: ${v(x, 'count')} new`, preheader: 'The updates you chose to receive in one email.',
    blocks: [{ h: `${v(x, 'count')} new updates` }, { p: v(x, 'titles', 'Open your account to read them.') }, { p: 'You chose a digest. Security notices, prices and payments always reach you straight away.' },
      { button: { label: 'Open your updates', href: `${BRAND.site}/account/updates` } }]
  }),
  staff_ledger_statement: (x) => ({
    category: 'staff', subject: `Books for ${v(x, 'month')}: ready to review`, preheader: 'The month has ended. Review it, then close it.',
    blocks: [{ h: `${v(x, 'month')} is ready to review` }, { p: `Revenue ${v(x, 'revenue')}, expenses ${v(x, 'expenses')}, net ${v(x, 'net')} (${v(x, 'currency', 'CAD')}).` },
      { p: 'Look over the GST/HST return and what is owed to partners, then close the month so it cannot change.' }, { button: { label: 'Open Accounting', href: `${BRAND.site}/admin/accounting` } }]
  }),
  staff_alert: (x) => ({
    category: 'staff', subject: v(x, 'title', 'Something needs the team').slice(0, 88), preheader: v(x, 'detail', 'Open it in the portal.').slice(0, 120),
    blocks: [{ h: v(x, 'title', 'Something needs the team') }, { p: v(x, 'detail', 'Open it in the portal for the details.') }, { p: 'It is also on your to-do list, as a push notice, and in the bot if your Telegram is linked.' },
      { button: { label: 'Open it', href: `${BRAND.site}${/^\/[a-z0-9/?=&_.-]*$/.test(v(x, 'link')) ? v(x, 'link') : '/staff/todos'}` } }]
  }),
  staff_job_failed: (x) => ({
    category: 'staff', subject: `A background job failed: ${v(x, 'job')}`, preheader: 'It will run again on the next minute.',
    blocks: [{ h: `The job "${v(x, 'job')}" failed` }, { p: v(x, 'error', 'No detail was recorded.') }, { p: 'It runs again on the next minute. You get one email per failure, not one per minute.' },
      { button: { label: 'Open the health page', href: `${BRAND.site}/admin/health` } }]
  }),
  // The Admin's daily email (migration 0042): the staff emails held back since the last one, one line per kind.
  admin_digest: (x) => ({
    category: 'staff', subject: `Your PiggyBank daily summary: ${v(x, 'count', '0')} ${Number(v(x, 'count', '0')) === 1 ? 'update' : 'updates'}`, preheader: 'Nothing here needed you at once.',
    blocks: [{ h: 'Your daily summary' }, { p: `${v(x, 'name') ? `Hi ${v(x, 'name').split(/\s+/)[0]}, ` : ''}${v(x, 'count', '0')} ${Number(v(x, 'count', '0')) === 1 ? 'update' : 'updates'} since the last summary. Nothing here needed you at once.` },
      ...v(x, 'lines').split('\n').filter(Boolean).map((l) => ({ p: l })), { p: 'Choose which emails come at once under Settings, Emails to you.' },
      { button: { label: 'Open the Admin portal', href: `${BRAND.site}/admin` } }]
  })
};

Object.assign(TEMPLATES, CARD_TEMPLATES, HOLDER_TEMPLATES);

export function renderEmail(code: string, vars: Vars, facts: BrandFacts = {}, unsubscribeUrl?: string, brand?: EmailBrand | null): Rendered & { category: Mail['category'] } {
  const t = TEMPLATES[code];
  if (!t) throw new Error(`unknown email code: ${code}`);
  const m = t(vars);
  if (brand) return { ...renderLicensee(m, brand), category: m.category };
  return { ...render({ ...m, unsubscribeUrl: m.category === 'marketing' ? unsubscribeUrl : undefined }, facts), category: m.category };
}
