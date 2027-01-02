import { hours, howToGet, joinWords, num, pct, usd, type SiteData } from './figures.ts';
import { placeNames, shipsTo, type Q } from './faq.ts';

// One page for each kind of card people search for (docs/seo/keywords.md, section 1), and one for the concierge licence.
// The site and the phone app both draw this text. Every number is a live figure; a claim about identity documents only says
// what we ask ourselves, never what the law allows and never that a payment is hidden.
export interface KeySection { h: string; text?: string; rows?: Array<{ label: string; value: string; note?: string }>; ticks?: string[]; steps?: Array<{ title: string; body: string }>; table?: { head: string[]; rows: string[][] }; link?: { label: string; href: string } }
export interface KeyDoc { h1: string; lead: string; cta: string; card?: number; sections: KeySection[]; faq: Q[] }
export interface KeyPage { name: string; title: string; description: string; doc: (d: SiteData) => KeyDoc; empty: { h1: string; lead: string } }

const except = (d: SiteData) => (d.restricted.length ? `, except ${placeNames(d.restricted)}` : '');
const firstCard = (d: SiteData) => (d.physical_first_usd ? usd(d.physical_first_usd * 100) : 'Free');
const kinds = (d: SiteData): NonNullable<KeySection['table']> => ({ head: ['', 'Virtual card', 'Physical card'], rows: [
  ['Ready', 'In seconds, in the chat', 'When the post brings it'], ['Use it', 'Online and for subscriptions', 'In shops and online'], ['Price', '$0', `${firstCard(d) === 'Free' ? 'First one free' : `First one ${firstCard(d)}`}, then ${usd(d.physical_usd * 100)}`],
  ['How many', `Up to ${joinWords(d.tiers.map((t) => `${t.virtual_max} on ${t.name}`))}`, 'Order one at a time'], ['We ask for', 'Nothing more', 'A shipping address'], ['Balance', 'Shared', 'Shared']] });
const start = [
  { title: 'Open the bot', body: 'Press Start in Telegram, or sign in on this site with your email address. Read the cardholder terms and accept them.' },
  { title: 'Add crypto', body: 'Pick a coin and a network. You see the fee and the amount that lands on your card before you send.' },
  { title: 'Pay', body: 'Open the card details in the secure view of the card issuer and use them where cards are accepted online.' }];

export const KEY_PAGES = {
  '/non-kyc-crypto-card': {
    name: 'Non-KYC card', title: 'Non-KYC crypto card: what we ask for', description: 'What PiggyBank asks for when you get a crypto card: an email address or your Telegram, and no identity documents from us. When more is asked, and what then.',
    empty: { h1: 'A non-KYC crypto card, in plain words', lead: 'To open an account we ask for an email address or your Telegram. We do not ask for or store identity documents.' },
    doc: (d) => ({ h1: 'A non-KYC crypto card, in plain words', cta: 'Get the card', card: 0,
      lead: 'To open an account we ask for an email address or your Telegram. We do not ask for or store identity documents. This page says what we do ask, when more can be asked, and what happens to your balance then.',
      sections: [
        { h: 'What we ask at sign-up', rows: [
          { label: 'An email address, or your Telegram', value: 'One of the two', note: 'It is how you sign in and how we reach you.' },
          { label: 'Your yes to the cardholder terms', value: 'Once', note: 'You are an adult, the card is for you, and you follow the laws where you live.' },
          { label: 'A spending PIN', value: 'You choose it', note: 'It is asked before money actions. We keep a scrambled copy that we cannot read.' },
          { label: 'A shipping address', value: 'Only for a physical card', note: 'Stored encrypted, and deleted 90 days after delivery.' },
          { label: 'Identity documents', value: 'We do not ask', note: 'No passport, no selfie and no proof of address is asked for or stored by us.' }] , link: { label: 'Everything we hold about you', href: '/legal/privacy' } },
        { h: 'When more can be asked', text: 'The card issuer makes and runs the card, and it has its own rules. It may ask for more in these cases. You then get a case in your account that says why.', ticks: [
          'A top-up is linked to stolen or sanctioned funds.', 'Payments look like somebody else is using your card.', 'Purchases that were fine are disputed again and again.', 'The card issuer asks us to act.', 'A court or an authority orders it.'],
          link: { label: 'When we act on an account', href: '/freeze-policy' } },
        { h: 'Your balance while we check', rows: [
          { label: 'First answer from a person', value: `Within ${hours(d.case_reply_hours)}` }, { label: 'Decision', value: `Within ${num(d.case_decision_days)} business days` },
          { label: 'A held top-up', value: 'Held, not taken' }, { label: 'If an account closes', value: 'The balance goes back to you', note: 'Unless a legal order stops us. We tell you as much as the order allows.' }], link: { label: 'How often it happens, month by month', href: '/transparency' } },
        { h: 'What non-KYC does not mean', ticks: ['It does not hide a payment. A blockchain is public, and the card issuer, the card network and the shop see a card payment like any other.', 'It does not change the law. The rules on crypto, cards and tax where you live still apply to you.', 'It does not switch off safety. Every top-up is screened, and we answer a valid legal order.'] }],
      faq: [
        { question: 'What does KYC mean?', answer: 'It is short for "know your customer": the check where a company asks for a passport, a selfie or proof of address. PiggyBank does not ask for or store those documents.' },
        { question: 'What do I need to get a card?', answer: 'An email address or a Telegram account, and your yes to the cardholder terms. A physical card also needs a shipping address.' },
        { question: 'Can I be asked for more later?', answer: 'Yes, in the cases on this page. We usually ask where a top-up came from. The card issuer may ask for more, and then you see that in a case in your account.' },
        { question: 'Can I use it where I live?', answer: `The card is offered worldwide${except(d)}. Rules on crypto and cards differ from place to place and we do not give legal advice, so check the ones where you live.` },
        { question: 'What does the card cost?', answer: `${pct(d.fee_bps)} when you top up, and $0 when you pay. The fee is the same for everybody.` }] })
  },
  '/virtual-crypto-card': {
    name: 'Virtual card', title: 'Virtual crypto card, ready in Telegram', description: 'A virtual crypto card you open in a Telegram chat: ready in seconds, $0 to open, with its own limit and an off switch. See how many you get and what it costs.',
    empty: { h1: 'A virtual card, ready in the chat', lead: 'Open a virtual crypto card in the Telegram bot and pay online from the balance you topped up.' },
    doc: (d) => { const single = d.tiers.find((t) => t.disposable); return { h1: 'A virtual card, ready in the chat', cta: 'Open a virtual card', card: 1,
      lead: 'Top up with crypto, open a virtual card in the Telegram bot and pay online a moment later. Open one for each shop or subscription, and end it when you are done.',
      sections: [
        { h: 'What each card gives you', ticks: ['Its own limit for a payment, a day and a month.', 'A freeze switch: one tap stops every payment.', 'Locks for online payments, foreign shops and single shops.', 'A message for every payment, with the reason and the fix when one is declined.', ...(single ? [`Single-use cards from the ${single.name} tier: they end after one payment.`] : [])], link: { label: 'Try the switches', href: '/how-it-works' } },
        { h: 'How to get one', steps: start },
        { h: 'How many, and how much', table: { head: ['Tier', 'Virtual cards', 'One payment', 'A day'], rows: d.tiers.map((t) => [t.name, `Up to ${t.virtual_max}`, usd(t.tx_cents), usd(t.day_cents)]) }, link: { label: 'Compare the tiers', href: '/tiers' } },
        { h: 'Virtual or physical?', text: 'Both spend the same balance, and you can hold both.', table: kinds(d), link: { label: 'The physical card', href: '/physical-card' } }],
      faq: [
        { question: 'What does a virtual card cost?', answer: `$0 to open and $0 to pay with. The only fee is ${pct(d.fee_bps)} when you top up.` },
        { question: 'Is it a debit card?', answer: 'You pay with money that is already on the card, like with a debit card. The exact word for it is prepaid: there is no credit and no interest.' },
        { question: 'Can I add it to Apple Pay or Google Pay?', answer: 'Not yet. Use the card number online today. We will say so in the bot when phone wallets are added.' },
        { question: 'Who can see the card number?', answer: 'You, in the secure view of the card issuer. The full number, the security code and the PIN never reach our website.' },
        { question: 'What if a shop keeps charging me?', answer: 'Block that shop, lower the limit, or end the card. Your other cards and your balance stay as they are.' }] }; }
  },
  '/crypto-debit-card': {
    name: 'Crypto debit card', title: 'Crypto debit card with one fee', description: 'How a crypto debit card works at PiggyBank: you top up with crypto, spend US dollars you already have, and pay one fee. Prices, limits and how it differs.',
    empty: { h1: 'A crypto debit card with one fee', lead: 'Top up with crypto and pay from that balance where cards are accepted. There is no credit and no interest.' },
    doc: (d) => ({ h1: 'A crypto debit card with one fee', cta: 'Get the card', card: 0,
      lead: `Send crypto, get a US dollar balance, and pay from it where cards are accepted. ${pct(d.fee_bps)} when you top up, $0 when you pay. No credit, no interest and no bill at the end of the month.`,
      sections: [
        { h: 'Is it really a debit card?', text: 'Most people say "crypto debit card" for a card that spends money you already have, and that is what this is. The exact word is prepaid: a debit card takes the money from a bank account, and ours takes it from the balance you topped up.', table: { head: ['', 'PiggyBank card', 'Bank debit card', 'Credit card'], rows: [
          ['Money comes from', 'Your top-ups', 'Your bank account', 'The bank, as a loan'], ['A bill later', 'No', 'No', 'Yes'], ['Interest', 'No', 'No', 'If you pay late'], ['Can you owe money?', 'No credit line', 'If the bank allows it', 'Yes']] } },
        { h: 'What it costs', rows: [{ label: 'Topping up', value: pct(d.fee_bps), note: 'Shown before you send. Your wallet pays its own network fee.' }, { label: 'Paying', value: '$0' }, { label: 'Paying in another currency', value: d.fx.replace(/\.$/, '') }, { label: 'A declined payment, a refund or a dispute', value: '$0' }], link: { label: 'Every price, with a calculator', href: '/fees' } },
        { h: 'How much you can spend', table: { head: ['Tier', 'One payment', 'A day', 'A month'], rows: d.tiers.map((t) => [t.name, usd(t.tx_cents), usd(t.day_cents), usd(t.month_cents)]) }, link: { label: 'How to move up a tier', href: '/tiers' } },
        { h: 'Which crypto it takes', text: `${joinWords([...new Set(d.assets.map((a) => a.symbol))])}. Each coin has its own networks, smallest top-up and usual time.`, link: { label: 'Coins and networks', href: '/spend' } }],
      faq: [
        { question: 'Is my crypto sold when I pay?', answer: 'It is turned into US dollars when you top up, at a rate you see first. When you pay, only that dollar balance moves, so the price of a coin no longer matters.' },
        { question: 'How long does a top-up take?', answer: 'That depends on the network: from under a minute to about an hour when Bitcoin is busy. The bot tells you when the balance is on the card.' },
        { question: 'Can I go below zero?', answer: 'There is no credit line. A payment that is larger than your balance is declined, and that costs nothing.' },
        { question: 'Do I earn anything back?', answer: `Yes: ${joinWords(d.tiers.map((t) => num(t.rate)), 'or')} points for each dollar you spend, depending on your tier. One point is worth ${d.point_cents} cents on your card.` },
        { question: 'Is there a plastic card too?', answer: `Yes. The first physical card is ${firstCard(d).toLowerCase()}, and a replacement is ${usd(d.physical_usd * 100)}.` }] })
  },
  '/physical-card': {
    name: 'Physical card', title: 'Physical crypto card: price and post', description: 'Order a physical PiggyBank card: what the first one and a replacement cost, the countries we post to, what each tier looks like and how to cancel an order.',
    empty: { h1: 'A crypto card you can hold', lead: 'Order a physical card from your account or the bot and use it in shops. It spends the same balance as your virtual cards.' },
    doc: (d) => { const lands = shipsTo(d.physical_countries); return { h1: 'A crypto card you can hold', cta: 'Order in the bot', card: 1,
      lead: 'Order a physical card from your account or the bot and use it in shops. It spends the same balance as your virtual cards, and it freezes with the same tap.',
      sections: [
        { h: 'What it costs', rows: [{ label: 'Your first card', value: firstCard(d) }, { label: 'A replacement', value: usd(d.physical_usd * 100) }, { label: 'Changed your mind?', value: '$0', note: 'Cancel until the card ships. A fee you paid goes back to your balance.' }] },
        { h: 'One look for each tier', table: { head: ['Tier', 'The card', 'How to get it'], rows: d.tiers.map((t) => [t.name, t.design, howToGet(t)]) }, link: { label: 'See the numbered metal card', href: '/vault' } },
        { h: `We post to ${num(lands.length)} countries`, text: `${joinWords(lands)}. Somewhere else? A virtual card needs no post.`, link: { label: 'The virtual card', href: '/virtual-crypto-card' } },
        { h: 'Virtual or physical?', table: kinds(d) }],
      faq: [
        { question: 'What do you do with my address?', answer: 'We use it to post the card. It is stored encrypted and deleted 90 days after delivery.' },
        { question: 'Is the number printed on the card?', answer: 'The plastic cards carry no number. You see the number in the secure view of the card issuer.' },
        { question: 'The card is lost. What now?', answer: 'Freeze it with one tap or send /lost in the bot. If it is gone for good, that card ends, and a new virtual card with the same balance is ready at once.' },
        { question: 'Where can I follow the parcel?', answer: 'In your account, under Cards. The tracking number shows there when the carrier gives us one.' }] }; }
  },
  '/licensing': {
    name: 'Licensing', title: 'License our concierge for your business', description: 'Run the PiggyBank concierge under your own brand: your offers in a widget on your site, your own email sender, crypto payments and an API. Ask us for a price.',
    empty: { h1: 'Our concierge, under your brand', lead: 'Let your customers ask for a service, see one price and pay in crypto, on your own site and in your own name.' },
    doc: () => ({ h1: 'Our concierge, under your brand', cta: 'Ask in the bot',
      lead: 'Let your customers ask for a service, see one price and pay in crypto, on your own site and in your own name. We run the software. You set the offers and the prices.',
      sections: [
        { h: 'What a licence includes', ticks: ['A widget with your offers for your website. It works only on the sites you name.', 'Your brand on it, and emails from your own domain once we have checked it.', 'A business account: requests with the longest wait first, your price, your offers, sales by month and invoices.', 'API keys that read your own offers and orders, and nobody else\'s.', 'Payment in crypto, matched to the right order by our system.'] },
        { h: 'How it goes', steps: [{ title: 'Write to us', body: 'Tell us what you offer and where your customers are. A person answers.' }, { title: 'We set you up', body: 'We add your business, your brand and your website. You add your offers.' }, { title: 'Your customers ask', body: 'You send one price for each request. When it is paid, you see it at once and the invoice is ready.' }] },
        { h: 'What it costs', text: 'One monthly licence fee, invoiced and paid in crypto. The fee depends on what you need, so ask us for a price.' }],
      faq: [
        { question: 'Do I see who my customers are?', answer: 'You see your own requests and orders. Email addresses of cardholders are masked.' },
        { question: 'Can another business see my orders?', answer: 'No. Each business sees only its own offers, requests and invoices.' },
        { question: 'Who bills my customer?', answer: 'You do. Each paid order has an invoice in the name of your business.' },
        { question: 'Do I need a PiggyBank card?', answer: 'No. You sign in with your email address, and your business page opens in the same account.' }] })
  }
} as const satisfies Record<string, KeyPage>;
export type KeyPath = keyof typeof KEY_PAGES;
/** Licensing sells the concierge: while the concierge is switched off the page is not indexed and nothing links to it. */
export const keyPageOpen = (path: string, d: SiteData | null): boolean => path !== '/licensing' || !!d?.concierge_on;

/** Every search page family, the pages for one kind of card included (REQ-012: every offer on every page). The site shell draws the bar on each. */
export const OFFER_FAMILIES = /^\/(spend|top-up|compare|alternatives|crypto|crypto-list|in|guides?|fees|faq|how-it-works|transparency|reviews|non-kyc-crypto-card|virtual-crypto-card|crypto-debit-card|physical-card|tiers|vault|refer|concierge|licensing)(\/|$)/;
/** Everything a cardholder gets, one line each: the bar on every page family, built once from the live figures. */
export function offerItems(d: SiteData): Array<{ label: string; value: string; href: string }> {
  const last = d.tiers[d.tiers.length - 1], most = Math.max(...d.tiers.map((t) => t.virtual_max)), share = Math.max(...d.tiers.map((t) => t.referral_bps));
  const coins = new Set(d.assets.map((a) => a.symbol)).size;
  return [
    { label: 'Top up with crypto', value: coins ? `${coins} ${coins === 1 ? 'coin' : 'coins'}, ${pct(d.fee_bps)} fee` : 'Coins and networks', href: '/spend' },
    { label: 'Virtual cards', value: `Up to ${most}, $0 each`, href: '/virtual-crypto-card' },
    { label: 'Physical card', value: `First one ${firstCard(d).toLowerCase()}`, href: '/physical-card' },
    ...(d.vault.total > 0 ? [{ label: 'Metal Vault card', value: `${num(d.vault.total)} numbered cards`, href: '/vault' }] : []),
    { label: 'Tiers and points', value: last ? `Up to ${num(last.rate)} points per $1` : 'Points when you spend', href: '/tiers' },
    { label: 'Refer a friend', value: `Up to ${pct(share)} of their spending`, href: '/refer' },
    ...(d.concierge_on ? [{ label: 'Concierge', value: 'Travel booked by a person', href: '/concierge' }, { label: 'For business', value: 'License the concierge', href: '/licensing' }] : [])];
}
