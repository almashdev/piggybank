import type { Deck } from '@almash/kit/src/learn/index.ts';

// The investor deck's slides (kit learn): see docs/kit/guides-academy-deck.md in the platform repo. Every figure names
// its source (the handoff pack and the build plan); fees, card numbers, traction and financials stay "to confirm"
// until the issuer and real numbers confirm them. PiggyBank stands on its own: no other brand appears here.
export const deck: Deck = {
  business: 'PiggyBank',
  title: 'PiggyBank: investor deck',
  asOf: '2026-12-24',
  slides: [
    { kind: 'title', title: 'PiggyBank', subtitle: 'A crypto card you order, top up and control in Telegram and on the web, with one fee, points and a concierge discount service.' },
    { kind: 'points', title: 'The problem', points: [
      'People who hold crypto want to spend it without a long sign-up.',
      'The loudest complaint about crypto cards is frozen money and silent support.',
      'Businesses that want to offer a card or discounts to their own customers have no ready, branded way to do it.'
    ] },
    { kind: 'points', title: 'Our answer', points: [
      'The card is ordered through the PiggyBank Telegram bot, the main call to action on the site.',
      'One fee: 4 percent on a top-up, shown before every payment. Rewards in points with a fixed value.',
      'A card people control themselves: freeze, limits, single-use cards, disputes and statements, in the bot and on the web.',
      'A concierge: discounted services for cardholders, paid in crypto, also sold to other businesses under licence.'
    ] },
    { kind: 'points', title: 'The product today', points: [
      'Our own card platform: a money ledger, crypto top-ups with a locked rate, card controls, points, three tiers and disputes.',
      'A public site with sourced facts on coins, networks and top-ups, a status page and a transparency page.',
      'Team portal: one work list, one inbox for every channel, a full page per cardholder, cases with dates.',
      'Admin: a second Admin for large money changes, accounting, social posts with approval, settings and health.',
      'Card data stays with the issuer: the full card number, security code and PIN are never stored by us.'
    ], note: 'From docs/releases/r5-card.md and r6.md. The live issuer connection waits for the issuer to share its API; until then a test issuer runs behind one setting.' },
    { kind: 'figures', title: 'The card in numbers', figures: [
      { label: 'Funding fee, the only fee on spending money', value: '4%', source: 'docs/product/CARD_SPEC.md, section 3.7' },
      { label: 'Tiers', value: '3', source: 'docs/product/CARD_SPEC.md, section 3.1' },
      { label: 'Points per dollar, by tier', value: '1, 2 or 4', source: 'docs/product/CARD_SPEC.md, section 3.1' },
      { label: 'Numbered metal Vault cards', value: '100', source: 'docs/product/CARD_SPEC.md, section 3.1' }
    ], note: 'All of these are settings an Admin can change, with a version and an audit entry.' },
    { kind: 'points', title: 'Revenue model', points: [
      'The funding fee: 4 percent of every top-up.',
      'Paid tiers: Truffle at $99 a year, Vault at $799 once with 12 months.',
      'Concierge: a margin on discounted services bought by cardholders.',
      'Licensing: monthly licence invoices to businesses that run the concierge under their own brand.',
      'The share of card interchange and the issuer costs: to confirm with the issuer.'
    ], note: 'Prices: docs/product/CARD_SPEC.md, section 8. Licensing and licence invoices are release R4 in docs/handoff/BUILD_PLAN.md.' },
    { kind: 'figures', title: 'Search reach', figures: [
      { label: 'Launch sitemap', value: '1,780 pages', source: 'docs/handoff/SEO_PAGES.md, header table' },
      { label: 'Addressable search page addresses', value: '261.7 million', source: 'docs/handoff/SEO_PAGES.md, header table' }
    ], note: 'Coin, network, comparison and top-up pages; each fact on a page names its source.' },
    { kind: 'figures', title: 'Traction', figures: [
      { label: 'Cardholders', value: 'to confirm', source: 'Team portal, Cardholders, once the issuer API is live' },
      { label: 'Concierge requests', value: 'to confirm', source: 'Admin, Concierge, once live' }
    ] },
    { kind: 'points', title: 'Operations', points: [
      'A small support team answers every channel in one inbox; automatic answers wait while a person is talking.',
      'Every restriction on an account opens a case the cardholder can see, with a date for the reply and the decision.',
      'Every fact on the site has a source and a checked-on date.',
      'Team accounts use a second sign-in step; every sensitive change is in the audit log.',
      'Each role trains in the academy.'
    ] },
    { kind: 'points', title: 'Roadmap', points: [
      'The card platform live on the issuer API.',
      'Apps for iOS and Android under PiggyBank\'s own developer account.',
      'The concierge widget and business-admin portal, then white label and licensing.',
      'Games, rewards and more languages.'
    ], note: 'From docs/handoff/BUILD_PLAN.md, releases R2 to R5.' },
    { kind: 'text', title: 'Risks we name', body: 'The card depends on the issuer and its API, and app stores may refuse a card app without identity checks (docs/handoff/OPEN_QUESTIONS.md). Both are tracked as open questions with a default.' },
    { kind: 'text', title: 'The ask', body: 'The amount, its use and the terms are to confirm with the owner before this deck is shared.' },
    { kind: 'updates', title: 'Latest updates', count: 3 }
  ]
};
