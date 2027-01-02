import type { TermsData } from '@/server/terms';
import { changeText } from './status.ts';
import { longDate } from '../../lib/dates.ts';

// The legal pages: the privacy notice and the site terms (fixed text), and the pages written from the live rules of the
// card (points terms, cardholder terms, account actions, support, deletion). The site and the app draw the same text.
// Every number of a rules page comes from the database (app.terms_public), so the page and the card can never differ.
// A paragraph may hold links written as [label](/path).
export interface LegalSection { h: string; p?: string[]; list?: string[]; rows?: Array<{ label: string; value: string; note?: string }> }
export interface LegalDoc { title: string; h1?: string; kicker?: string; description: string; lead?: string; sections: LegalSection[]; cta?: { label: string; path: string } }
type Tuple = { title: string; description: string; sections: Array<[string, string[]]> };
export const LEGAL_VERSION = 'January 2027';

const PRIVACY: LegalDoc = { title: 'Privacy notice', description: 'What PiggyBank collects on the website, in the bot and with the card, why, who sees it, how long it is kept, and how to have it erased.',
  lead: 'What we hold about you, why, for how long, and how to have it erased. In plain words.',
  sections: [
    { h: 'What we collect on the website', list: ['An email address and anything you type, when you send a form or a chat message.', 'What you typed and did not send: if you leave your email address in one of our forms and go without sending it, we keep it with the name you gave, the name of the form and its page for up to 90 days, so a person can offer to help you finish. We keep nothing else you typed, and it adds you to no mailing list. We do not do this if you declined the cookie, or if your browser sends Global Privacy Control. Ask us and we delete it.', 'A count of page visits tied to a first-party cookie if you accept it, or to a short-lived daily key if you decline.', 'The rough place of a visit: country, region, city and a position rounded to about 10 km. Our network provider works it out; we do not ask your device.', 'A salted hash in place of your IP address. It cannot be turned back into the address.'] },
    { h: 'When you email us', p: ['We keep the address, the words and the photos or PDF files you send, with our answers, so that a person can help you. An email that no person wrote is deleted after 30 days, and others we set aside after 180.'] },
    { h: 'What we collect in the bot', list: ['Your Telegram user id, user name and first name.', 'The messages you send to the bot and our replies.'] },
    { h: 'What we collect when you have a card', list: [
      'How you sign in: your email address or your Telegram link, and scrambled copies of your password, spending PIN and recovery codes that we cannot read back.',
      'Card activity: each payment with its amount, currency, merchant, merchant category, country, time and result, and the last four digits and expiry date of your card.',
      'Top-ups: the coin, the network, the amount, the transaction id on the blockchain and the deposit address made for you. A blockchain is public, so anyone can see a transfer there.',
      'Wallet signals: a scrambled fingerprint of the wallet a top-up came from. It cannot be turned back into the address.',
      'Your shipping address, when you order a physical card. It is stored encrypted.',
      'Points, tier, referrals, orders, invoices, reviews, cases, disputes and the files you add to a dispute.',
      'Your sessions with the browser and the country of each sign-in, the devices that get our alerts and your notification choices.'] },
    { h: 'Voice instead of typing', p: ['When you press "Speak instead of typing" in your account on the website or in the app, or "Fill by voice" in the app, the recording goes through our server to Cloudflare, whose speech service turns it into words. We do not keep the recording. Never say a card number, a code or a PIN aloud there.'] },
    { h: 'Automatic answers', p: ['What you write to us in the chat, in a form or by email may be read by AI services run by Cloudflare and Anthropic, to write an answer. Our team can read it too. In our phone app, we ask you before your first chat message is sent. Never write a card number, a code or a PIN there.'] },
    { h: 'Alerts and errors in the phone app', p: ['If you turn on alerts, we keep the code your phone gives for sending them. We remove it when you turn alerts off or sign out. If something breaks in the app, it sends us the error message, the app version and the kind of phone system, with no name, email address or number in it.'] },
    { h: 'What we never collect', list: ['This website and the bot do not ask for or store identity documents.', 'We never ask for full card numbers, security codes or card PINs. The card issuer holds them and shows them only in its own secure view.'] },
    { h: 'Why we use it', list: ['To run your account: payments, top-ups, points, cards by post and the messages about them.', 'To answer you.', 'To keep accounts and money safe: sign-in alerts, payment checks and screening of incoming top-ups for stolen or sanctioned funds.', 'To check that referral earnings are honest. We compare scrambled fingerprints of devices, wallets and payout cards between the two accounts. A match puts that earning on hold until a person looks at it.', 'To keep the money records we must keep, and to see which pages help.', 'To send news, only if you ticked the box. Every news email has an unsubscribe link.', 'To offer a gift of points only where we may: we look at the country your card was sent to and the countries you signed in from in the last 90 days.'] },
    { h: 'Who sees it', p: ['We do not sell data and we run no advertising trackers. These receive only what their part needs:'], list: [
      'The card issuer: what it needs to make your card, decide payments, post a physical card and handle disputes. It keeps its own records under its own rules.',
      'The funding processor: the deposit address made for you and each top-up sent to it.',
      'The screening provider: the wallet address and transaction id of a top-up, to check it for stolen or sanctioned funds. It does not get your name, email or Telegram link.',
      'The message carriers: Telegram for the bot, our email provider for email, and the push service of your phone or browser for alerts.',
      'The speech service, Cloudflare: a recording you make in your account or in the app, only to turn it into words. It does not get your name or email.',
      'A business you order from: your order and what you wrote in it.',
      'The AI services, run by Cloudflare and Anthropic: what you write to us, only to write an answer.',
      'Our own team, each person only as far as their role needs. Opening your account in read-only view is written in a log each time.',
      'An authority, when a valid legal order says we must.'] },
    { h: 'How long we keep it', rows: [
      { label: 'Visit records', value: '180 days' }, { label: 'The rough place of a visit', value: '8 days', note: 'The country stays with the visit record' }, { label: 'Shipping address', value: '90 days after the card is delivered', note: 'Then it is deleted. The country goes when you delete your account' },
      { label: 'Sign-in links', value: '7 days after they end' }, { label: 'Notices in your account', value: 'One year' },
      { label: 'Messages, cases and files', value: 'While your account is open' }, { label: 'Everything else about you', value: 'Until you delete your account' },
      { label: 'Money records', value: 'As long as accounting and card rules ask', note: 'After a deletion they hold no name, email, Telegram link or address' }] },
    { h: 'Deleting your account', p: ['You can delete your account yourself, in your account or in the app. [How deletion works](/delete-account) says what is erased, what stays and how to stop it.'] },
    { h: 'Your choices', p: ['You can see, correct or delete what we hold about you, get a copy of it, or withdraw a consent you gave. Write to us in the bot, in your account or by email. A person answers.'] }
  ] };

const SITE: Record<string, Tuple> = {
  terms: { title: 'Terms of use', description: 'The terms for using the PiggyBank website and Telegram bot. The card itself is covered by the cardholder terms you accept in the bot.',
    sections: [
      ['This website', ['This site explains the PiggyBank card and sends you to our Telegram bot. Using the site does not by itself open an account or issue a card.']],
      ['The card', ['The card is provided under the [cardholder terms](/cardholder-terms), which you accept before you get a card. Where those terms and this page differ, the cardholder terms apply.']],
      ['Your part', ['Use the site and the bot lawfully and for yourself. You are responsible for following the laws that apply where you live, including tax rules.', 'Send top-ups only on the network the bot shows. A transfer sent on another network cannot be recovered by us.']],
      ['No advice', ['Nothing here is investment, legal or tax advice. Crypto prices move and you can lose money.']],
      ['Changes', ['We may update these terms. The version at the top of the page is the latest one.']]
    ] },
  cancellation: { title: 'Cancellation and refunds', description: 'How to cancel a concierge request or a physical card order, when a price runs out, and when money goes back to your balance.',
    sections: [
      ['Concierge requests', ['You can cancel a request in your account any time before you pay. Nothing is charged for a cancelled request.', 'A price from a business runs out after the time shown with it. If no payment arrived by then, the request closes and you can ask for a new price.']],
      ['If an order cannot be fulfilled', ['When an order paid from your card balance cannot be fulfilled, the amount and any points you used go back to your balance.']],
      ['Physical cards', ['You can cancel a physical card order until it ships. If a fee was charged for it, the fee goes back to your balance.', 'A card you no longer want can be frozen or ended in your account at any time.']],
      ['Payments sent in error', ['A crypto transfer sent on the wrong network or in the wrong amount cannot be reversed by us. If the amount does not match a price, our team checks it and writes to you in your account.']],
      ['How to ask', ['Use Cases in your account or write to us in the bot. Our team answers.']]
    ] },
  cookies: { title: 'Cookie notice', description: 'The cookies the PiggyBank website sets: one visit counter you can decline, and the cookies that keep the site working.',
    sections: [
      ['Cookies we set', ['pb_c: remembers whether you accepted or declined the visit counter. 13 months.', 'pb_v: a random first-party id that lets us count a return visit. Set only if you accept. 13 months.', 'pb_chat: keeps your chat thread in this browser. Set only when you send a chat message. 30 days.', 'pb_ref: remembers that you came through a partner link. Set only when you open such a link. 30 days.', 'pb_ch: remembers which of our own links you came through, for example from a post. Set only when you open such a link. 30 days.', 'A sign-in cookie on the account pages and one for our own team, set only when someone signs in.', 'pb_dev: a random device id, set when a cardholder signs in. We keep only a scrambled copy and use it for the referral check. Two years.']],
      ['What we never set', ['No advertising cookies, no third-party analytics, no cross-site tracking.']],
      ['Changing your mind', ['Open Cookie choices at the foot of any page and choose again. Clearing this site\'s cookies in your browser also brings the notice back.']]
    ] }
};

const fromTuple = (d: Tuple): LegalDoc => ({ title: d.title, description: d.description, sections: d.sections.map(([h, p]) => ({ h, p })) });
/** The pages under /legal/<doc>. */
export const LEGAL: Record<string, LegalDoc> = { privacy: PRIVACY, ...Object.fromEntries(Object.entries(SITE).map(([k, d]) => [k, fromTuple(d)])) };

const usd = (cents: number) => `$${(cents / 100).toLocaleString('en-US', cents % 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;
const num = (n: number) => n.toLocaleString('en-US');
/** 0.5 cents a point: "$0.005", and how many points make one dollar. */
const pointUsd = (c: number) => `$${(c / 100).toFixed(4).replace(/0+$/, '')}`;
const price = (x: TermsData['tiers'][number]) => (x.price_cents ? `${usd(x.price_cents)}${x.one_time ? ' once' : ' a year'}` : 'Free');

type Rules = (t: TermsData) => LegalDoc;
/** The pages written from the rules in the database, by path. */
export const RULES: Record<string, { title: string; name: string; note: string; description: string; doc: Rules }> = {
  '/rewards-terms': { title: 'PiggyBank points and rewards terms', name: 'Points terms', note: 'What points are worth, when they unlock and when they expire',
    description: 'What a PiggyBank point is worth, what earns points, when they unlock and expire, how refunds work, and how much notice you get before a change.',
    doc: (t) => ({ title: 'PiggyBank points and rewards terms', h1: 'Points and rewards terms', kicker: 'Points', description: '', lead: `One point is worth ${pointUsd(t.point_cents)} as card balance: ${num(Math.round(100 / t.point_cents))} points are $1.`,
      sections: [
        { h: 'What you earn', p: ['You earn points on card purchases, counted in US dollars when the purchase settles.', 'In some countries we may add a small gift of points on a holiday to accounts that use their card. A gift does not count toward a tier and does not change when your points expire.'], rows: t.tiers.map((x) => ({ label: x.name, value: `${x.rate} ${x.rate === 1 ? 'point' : 'points'} for each $1`, note: x.cap ? `Up to ${num(x.cap)} points a month` : 'No monthly limit' })) },
        { h: 'What does not earn', p: ['Top-ups, fees, tier prices and refunded purchases earn nothing. These kinds of merchant earn nothing either:'], list: t.no_points },
        { h: 'From pending to yours', list: [`Pending: from the moment you pay until the purchase settles.`, `Confirmed: the purchase has settled. The points unlock ${t.unlock_days} days later, because most refunds happen in that time.`, `Available: yours to use, once your points reach ${num(t.min_redeem)}.`] },
        { h: 'What you can do with them', rows: [
          { label: 'Card balance', value: `${num(t.min_redeem)} points = ${usd(t.min_redeem * t.point_cents)}`, note: `You can undo it within ${t.undo_min} minutes while the money is not spent` },
          { label: 'Concierge orders', value: `${t.concierge_x} times the value`, note: `${num(t.min_redeem)} points = ${usd(Math.round(t.min_redeem * t.point_cents * t.concierge_x))}` },
          { label: 'Shop items', value: t.merch_x === 1 ? 'The same value' : `${t.merch_x} times the value` }] },
        { h: 'Refunds and disputes', p: ['When a purchase is refunded, its points go back in the same share: half refunded, half the points. When you win a dispute, the points of that purchase go back too.', 'If you already used those points, your points go below zero and your next points fill the gap. We do not take money from your card balance for it.'] },
        { h: 'When points expire', p: [`Points do not expire while you use your card. They expire after ${t.expiry_months} months without a card purchase. We tell you 30 days and 7 days before.`] },
        { h: 'Referral earnings', p: [`Share your code and earn a share of what your friends spend, for as long as both accounts are open. Each earning is added to your card balance ${t.referral_pay_days} days after the purchase settles, and at the latest ${t.referral_due_days} days after it.`], rows: t.tiers.map((x) => ({ label: x.name, value: `${x.referral_bps / 100}% of their spending` })) },
        { h: 'Fair use', list: ['Points belong to your account. They cannot be sold or moved to another person.', `More than ${num(t.daily_review)} points in one day starts a check by a person. It does not stop your card.`, 'Buying and refunding again and again at one merchant, or referring yourself, puts those points or earnings on hold until a person has looked. You see the reason in your account.'] },
        { h: 'If these terms change', p: [`A change that is worse for you starts ${t.notice_days} days after we tell you, by email, in the bot and in your account. It applies to points you earn from that day. Points you already have keep their value.`, 'Every change, with the old and the new value, is listed here and on the [transparency page](/transparency).'],
          list: t.changes.length ? t.changes.map((c) => `${longDate(c.at)}: ${changeText(c)}`) : ['No changes yet.'] },
        { h: 'What points are not', p: ['Points are a thank you for using the card. They are not money, not a deposit and not an investment, and they are never paid out as crypto or cash.'] }
      ], cta: { label: 'See your points', path: '/account/rewards' } }) },
  '/cardholder-terms': { title: 'PiggyBank cardholder terms', name: 'Cardholder terms', note: 'The terms you accept before you get a card',
    description: 'The terms of the PiggyBank card in plain words: top-ups, fees, limits, points, lost cards, disputes, account actions, closing and changes.',
    doc: (t) => ({ title: 'PiggyBank cardholder terms', h1: 'Cardholder terms', kicker: `Version ${t.version}`, description: '', lead: 'The rules between you and PiggyBank for the card. You accept them once, before your first card is made, and again when we change them.',
      sections: [
        { h: 'The card', p: ['The PiggyBank card is a prepaid card. You top it up with crypto, the value becomes a US dollar balance, and you spend that balance where cards are accepted. There is no credit and no interest.', t.custody, 'The card itself is made and run by our card issuer. It decides payments together with us, and it holds the full card number.'] },
        { h: 'Who can use it', list: ['You are an adult where you live.', 'You use the card and the account for yourself.', 'You follow the laws that apply to you, including tax rules.', 'The card is not used for anything unlawful.'] },
        { h: 'Topping up', list: [`You see the rate, the fee and the amount that lands on your card before you send. The rate is held for ${t.quote_min} minutes.`, `If a transfer arrives later and the rate moved against you by more than ${t.rate_move_pct}%, we ask you before we add it.`, 'Send only the coin shown, on the network shown. A transfer on another network can be lost.', 'Every top-up is screened for stolen or sanctioned funds. A flagged top-up is held, not taken: you get a case and a person looks at it. See [when we act on an account](/freeze-policy).', 'A top-up below the minimum waits until more arrives, or a person sends it back on request.'] },
        { h: 'What it costs', rows: [{ label: 'Top-up', value: `${t.fee_bps / 100}% of each top-up`, note: 'Your wallet pays its own network fee' }, { label: 'Paying, declines, refunds, disputes', value: '$0' }, { label: 'Purchases in another currency', value: t.fx },
          { label: 'First physical card', value: t.physical_first_usd ? usd(t.physical_first_usd * 100) : '$0' }, { label: 'Replacement physical card', value: usd(t.physical_usd * 100) }, ...t.tiers.map((x) => ({ label: `${x.name} tier`, value: price(x), note: x.spend_cents ? `Or by spending ${usd(x.spend_cents)} in 90 days` : undefined }))] },
        { h: 'How much you can spend', rows: t.tiers.map((x) => ({ label: x.name, value: `${usd(x.day_cents)} a day`, note: `${usd(x.tx_cents)} a payment, ${usd(x.month_cents)} a month` })), p: ['You can set lower limits for each card yourself.'] },
        { h: 'Tiers', p: [`Your tier goes up by itself when your spending reaches the next level, or when you buy it. A bought tier lasts ${t.tiers.find((x) => x.term_days)?.term_days ?? 365} days and does not renew by itself. Before a tier goes down you get ${t.grace_days} days of notice.`] },
        { h: 'Points', p: ['The [points terms](/rewards-terms) say what you earn, what it is worth and when it expires.'] },
        { h: 'Keep your card safe', list: ['Keep your PIN, recovery codes, email and Telegram account to yourself.', 'Lost your card or your phone? Freeze the card at once in the app, on the site or in the bot. It takes one tap.', 'Tell us about a payment that was not yours as soon as you see it.', `After a sign-in with a recovery code, money actions wait ${t.recovery_hold_hours} hours. That protects you when someone else has your code.`, 'PiggyBank will never ask for your PIN, security code or Telegram code.'] },
        { h: 'Disputes', p: [`You can dispute a purchase within ${t.dispute_days} days after it settles: not yours, not received, not as described, charged twice or a wrong amount. Disputes are free. The card issuer and the card network decide them, and you follow each step in your account.`] },
        { h: 'Pausing and closing', list: [`You can pause your cards for up to ${t.pause_max_days} days, and end any card at any time.`, 'You can close and delete your account at any time. Spend your balance first, or ask support to send it back. [How deletion works](/delete-account).'] },
        { h: 'When we act on an account', p: ['We or the card issuer may restrict an account only for the reasons on the [account actions page](/freeze-policy). It also says what you see, how fast a person answers and what happens to your balance.'] },
        { h: 'If the card service ever ends', p: [`You get ${t.wind_down_days} days of notice, and your balance can be taken out for ${t.wind_down_months} months after that.`] },
        { h: 'Changes to these terms', p: [`A change to points, fees or tiers that is worse for you starts ${t.notice_days} days after we tell you. For other changes you see the new version and accept it before you go on. If you do not agree, you can close your account and take your balance with you.`] },
        { h: 'No advice', p: ['Crypto prices move and you can lose money before you top up. Nothing we write is investment, legal or tax advice.'] },
        { h: 'Questions and complaints', p: ['Open a case in your account or write in the bot. A person answers within the time on the [support page](/support).'] }
      ] }) },
  '/freeze-policy': { title: 'When PiggyBank restricts an account', name: 'Account actions', note: 'When an account is restricted, what you see and how fast we decide',
    description: 'The only reasons a PiggyBank account is restricted, what you see at once, how fast a person answers and decides, and what happens to your balance.',
    doc: (t) => ({ title: 'When PiggyBank restricts an account', h1: 'When we act on an account', kicker: 'Account actions', description: '', lead: 'A frozen account with no answer is the worst thing a card company can do. These are the rules we hold ourselves to.',
      sections: [
        { h: 'The only reasons', rows: [{ label: 'Flagged top-up', value: 'The screening found a link to stolen or sanctioned funds' }, { label: 'Unusual activity', value: 'Payments that look like someone else is using your card' }, { label: 'Dispute abuse', value: 'Disputes of purchases that were fine, again and again' }, { label: 'Issuer request', value: 'The card issuer asks us to' }, { label: 'Legal order', value: 'A court or an authority orders it' }] },
        { h: 'What you see at once', p: ['A case in your account and a message by bot and email, with:'], list: ['what is restricted and what still works,', 'the reason, from the list above,', 'what we need from you, if anything,', 'when you hear from a person and when we decide,', 'your case number.'] },
        { h: 'How fast', rows: [{ label: 'First answer from a person', value: `Within ${t.case_reply_hours} hours`, note: 'Sooner on a higher tier' }, { label: 'Decision', value: `Within ${t.case_decision_bdays} business days`, note: 'If we need longer, you get a written update with the reason' }] },
        { h: 'Your balance', p: ['Your balance stays yours. A held top-up is held, not taken. If an account closes, the balance goes back to you, unless a legal order stops us. In that case we tell you as much as the order allows.'] },
        { h: 'What we may ask', p: ['Usually where a top-up came from. We do not ask for or store identity documents ourselves. The card issuer may ask for more in the cases above, and then you see that in your case.'] },
        { h: 'If you disagree', p: ['Answer in the case. A person looks at it again and writes the reason down.'] },
        { h: 'How often it happens', p: ['The [transparency page](/transparency) shows how many accounts we restricted each month, why, and how long decisions took.'] },
        { h: 'Freezing it yourself', p: ['You can freeze any card in one tap, in the app, on the site or in the bot. Unfreezing asks for your spending PIN.'] }
      ], cta: { label: 'See your cases', path: '/account/cases' } }) },
  '/support': { title: 'PiggyBank support: how fast we answer', name: 'Support', note: 'Where to write, and how fast a person answers',
    description: 'How to reach a person at PiggyBank, how fast each tier gets a first answer, what to do about a lost card, and how to spot a fake support account.',
    doc: (t) => ({ title: 'PiggyBank support', h1: 'Our team answers', kicker: 'Support', description: '', lead: 'Write in the bot, in your account or in the app. It is one inbox, and our team replies in the same place. Simple questions may get an automated answer first, and you can ask for a person at any time.',
      sections: [
        { h: 'How fast', p: ['The time until a person first answers a case:'], rows: t.tiers.map((x) => ({ label: x.name, value: `Within ${x.support_hours} hours` })) },
        { h: 'Money and account problems go first', p: [`When your account is restricted or a top-up is held, a person answers within ${t.case_reply_hours} hours on every tier, and decides within ${t.case_decision_bdays} business days.`] },
        { h: 'Where to write', list: ['In the bot: tap /support.', 'In your account: [Cases](/account/cases). Your question gets a number and a time.', 'Without an account: the [contact page](/contact).'] },
        { h: 'Do this right now', rows: [{ label: 'Lost card', value: 'Freeze it in one tap', note: 'Then choose found it, or it is gone. A new virtual card is ready at once' }, { label: 'A payment you did not make', value: 'Freeze the card, then open a dispute', note: `Up to ${t.dispute_days} days after it settles. Free` }, { label: 'A top-up that is missing', value: 'Open the top-up in your account', note: 'It shows each confirmation. Then write to us with the transaction id' }, { label: 'Lost your Telegram', value: 'Sign in with a recovery code', note: `Money actions wait ${t.recovery_hold_hours} hours after that` }] },
        { h: 'Is it really us?', list: ['We never message you first about a problem and ask for a code.', 'We never ask for your PIN, security code, Telegram code, recovery codes or a wallet phrase.', 'We never ask you to send crypto to unlock an account or a payment.', 'Not sure? Open the bot from this website and ask there.'] },
        { h: 'Are we keeping it?', p: ['How often we answered in time is on the [transparency page](/transparency). Is something down? See the [service status](/status).'] }
      ], cta: { label: 'Open a case', path: '/account/cases' } }) },
  '/delete-account': { title: 'Delete your PiggyBank account', name: 'Delete your account', note: 'What is erased, what stays and how to stop it',
    description: 'How to delete your PiggyBank account and the data in it: the steps, what is erased, which money records stay without your name, and how to stop it.',
    doc: (t) => ({ title: 'Delete your PiggyBank account', h1: 'Delete your account', kicker: 'Your data', description: '', lead: `You can do it yourself, on the site or in the app. Your account is erased ${t.delete_hold_days} days after you ask, and you can stop it until then.`,
      sections: [
        { h: 'How to do it', list: ['Sign in to [your account](/account/delete), or open the PiggyBank app.', 'Choose Delete account. You see what is in the way, for example a balance.', 'Confirm. You get a message with the date.'] },
        { h: 'Before the day comes', list: ['Spend your balance, or ask support to send it back.', 'Use your points. They end with the account.', 'Let open payments, top-ups, disputes and cases finish. Nothing is erased while one is open.', `Changed your mind? Stop it on the same page, any time in the ${t.delete_hold_days} days.`] },
        { h: 'What is erased', list: ['Your email address, Telegram link, password, PIN and recovery codes.', 'Your messages with us, your cases, reviews and the files you sent.', 'Your shipping address, devices, sessions, notification choices and deposit addresses.', 'Your visits to this site, as far as they are linked to you, and every mailing list entry.', 'Your cards end, and the card issuer is told to close them.'] },
        { h: 'What stays, without your name', p: ['We keep the money records we must keep: top-ups with their blockchain transaction id, card payments, balance entries, points entries and invoices. They point at an empty account. It holds no name, email, Telegram link or address.', 'The card issuer keeps its own records under its own rules.'] },
        { h: 'Without signing in', p: ['Lost your sign-in? Write to us on the [contact page](/contact) or in the bot. A person checks that the account is yours, then starts the same steps.'] }
      ], cta: { label: 'Delete my account', path: '/account/delete' } }) }
};
