// REQ-083: the public menu, built by the kit's SiteMenu. The footer lists the same pages in the same groups, plus the legal ones.
import type { MenuItem } from '@almash/kit/site-menu';

export const MENU: MenuItem[] = [
  { label: 'Card', href: '/how-it-works', allLabel: 'How it works', children: [
    { label: 'How it works', href: '/how-it-works' }, { label: 'Virtual card', href: '/virtual-crypto-card' }, { label: 'Physical card', href: '/physical-card' }, { label: 'Tiers and rewards', href: '/tiers' }, { label: 'The Vault card', href: '/vault' }, { label: 'Concierge', href: '/concierge' }, { label: 'Refer a friend', href: '/refer' }
  ] },
  { label: 'Fees', href: '/fees', hint: 'One fee, and what costs nothing' },
  { label: 'Coins', href: '/spend', allLabel: 'Coins and networks', children: [
    { label: 'Coins and networks', href: '/spend' }, { label: 'Find your coin', href: '/crypto' }, { label: 'Countries', href: '/in' }
  ] },
  { label: 'Compare', href: '/compare', hint: 'What to ask any crypto card' },
  { label: 'Help', href: '/faq', allLabel: 'Questions', children: [
    { label: 'Questions', href: '/faq' }, { label: 'Answers', href: '/answers' }, { label: 'Guides', href: '/guides' }, { label: 'Cardholder guide', href: '/guide' }, { label: 'Service status', href: '/status' }, { label: 'Support', href: '/support' }, { label: 'Contact', href: '/contact' }
  ] }
];
/** Footer links of the Card column that the menu does not hold: the pages for what people search for. */
export const CARD_KINDS: ReadonlyArray<{ label: string; href: string }> = [{ label: 'Crypto debit card', href: '/crypto-debit-card' }, { label: 'Non-KYC card', href: '/non-kyc-crypto-card' }];
/** The last footer column: the company and its rules. */
export const COMPANY: ReadonlyArray<{ label: string; href: string }> = [
  { label: 'About', href: '/about' }, { label: 'Transparency', href: '/transparency' }, { label: 'Reviews', href: '/reviews' }, { label: 'For business', href: '/licensing' }, { label: 'Careers', href: '/careers' }, { label: 'Search', href: '/search' }
];
export const LEGAL_LINKS: ReadonlyArray<{ label: string; href: string }> = [
  { label: 'Privacy', href: '/legal/privacy' }, { label: 'Terms', href: '/legal/terms' }, { label: 'Cardholder terms', href: '/cardholder-terms' }, { label: 'Points terms', href: '/rewards-terms' }, { label: 'Account actions', href: '/freeze-policy' }, { label: 'Cancellation', href: '/legal/cancellation' }, { label: 'Cookies', href: '/legal/cookies' }, { label: 'Delete your account', href: '/delete-account' }
];
