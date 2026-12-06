import type { Deck } from '@almash/kit/src/learn/index.ts';

// The investor deck's slides (kit learn): see docs/kit/guides-academy-deck.md in the platform repo. Every figure names
// its source (the handoff pack and the build plan); fees, card numbers, traction and financials stay "to confirm"
// until the issuer and real numbers confirm them. PiggyBank stands on its own: no other brand appears here.
export const deck: Deck = {
  business: 'PiggyBank',
  title: 'PiggyBank: investor deck',
  asOf: '2026-11-14',
  slides: [
    { kind: 'title', title: 'PiggyBank', subtitle: 'A crypto card you get through Telegram, with a cardholder portal and a concierge discount service.' },
    { kind: 'points', title: 'The problem', points: [
      'People who hold crypto want to spend it without a long sign-up.',
      'Card providers leave cardholders with little support and no view of their card.',
      'Businesses that want to offer a card or discounts to their own customers have no ready, branded way to do it.'
    ] },
    { kind: 'points', title: 'Our answer', points: [
      'The card is ordered through the PiggyBank Telegram bot, the main call to action on the site.',
      'A cardholder portal: card status, recent payments, top-up addresses, support and data deletion.',
      'A concierge: discounted services for cardholders, paid in crypto, also sold to other businesses under licence.'
    ] },
    { kind: 'points', title: 'The product today', points: [
      'Marketing site with sourced facts on coins, networks and top-ups.',
      'Team portal: leads, the Telegram inbox, website chat, cardholders, reviews and search.',
      'Admin: settings, facts, the concierge, tax and promo codes, campaigns, referral partners, licensees and health.',
      'Card data stays with the issuer: the full card number, security code and PIN are never shown or stored on the site.'
    ], note: 'Issuer and crypto payments stay behind settings with fake adapters until the issuer shares its API.' },
    { kind: 'points', title: 'Revenue model', points: [
      'Concierge: a margin on discounted services bought by cardholders.',
      'Licensing: monthly licence invoices to businesses that run the concierge under their own brand.',
      'Card fees and the share PiggyBank keeps: to confirm with the issuer.'
    ], note: 'Licensing and licence invoices are release R4 in docs/handoff/BUILD_PLAN.md.' },
    { kind: 'figures', title: 'Search reach', figures: [
      { label: 'Launch sitemap', value: '1,780 pages', source: 'docs/handoff/SEO_PAGES.md, header table' },
      { label: 'Addressable search page addresses', value: '261.7 million', source: 'docs/handoff/SEO_PAGES.md, header table' }
    ], note: 'Coin, network, comparison and top-up pages; each fact on a page names its source.' },
    { kind: 'figures', title: 'Traction', figures: [
      { label: 'Cardholders', value: 'to confirm', source: 'Team portal, Cardholders, once the issuer API is live' },
      { label: 'Concierge requests', value: 'to confirm', source: 'Admin, Concierge, once live' }
    ] },
    { kind: 'points', title: 'Operations', points: [
      'A small support team answers Telegram and website chat; automatic answers wait while a person is talking.',
      'Every fact on the site has a source and a checked-on date.',
      'Team accounts use a second sign-in step; every sensitive change is in the audit log.',
      'Each role trains in the academy.'
    ] },
    { kind: 'points', title: 'Roadmap', points: [
      'The cardholder portal on the issuer API.',
      'Apps for iOS and Android under PiggyBank\'s own developer account.',
      'The concierge widget and business-admin portal, then white label and licensing.',
      'Games, rewards and more languages.'
    ], note: 'From docs/handoff/BUILD_PLAN.md, releases R2 to R5.' },
    { kind: 'text', title: 'Risks we name', body: 'The card depends on the issuer and its API, and app stores may refuse a card app without identity checks (docs/handoff/OPEN_QUESTIONS.md). Both are tracked as open questions with a default.' },
    { kind: 'text', title: 'The ask', body: 'The amount, its use and the terms are to confirm with the owner before this deck is shared.' },
    { kind: 'updates', title: 'Latest updates', count: 3 }
  ]
};
