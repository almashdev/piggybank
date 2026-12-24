// REQ-083: the public menu, built by the kit's SiteMenu.
import type { MenuItem } from '@almash/kit/site-menu';

export const MENU: MenuItem[] = [
  { label: 'How it works', href: '/how-it-works' },
  { label: 'Fees', href: '/fees', hint: 'Fees and limits' },
  { label: 'Coins', href: '/spend', hint: 'Coins and networks you can spend' },
  { label: 'Compare', href: '/compare', hint: 'PiggyBank against other crypto cards' },
  { label: 'Learn', href: '/guide', allLabel: 'Cardholder guide', children: [
    { label: 'Cardholder guide', href: '/guide' }, { label: 'Countries', href: '/in' }, { label: 'Questions', href: '/faq' },
    { label: 'Reviews', href: '/reviews' }, { label: 'Transparency', href: '/transparency' }, { label: 'Service status', href: '/status' }, { label: 'Support', href: '/support' }, { label: 'About', href: '/about' },
  ] },
  { label: 'Contact', href: '/contact' },
];
