// Site address to native screen. Every public screen takes one param, the site path, and reads GET /page<path>.
// The screen names are the values of parity.json for the public routes.
export type Target = { kind: 'screen'; name: string; params: { path: string } } | { kind: 'external'; url: string };

const STATIC: Record<string, string> = {
  '/': 'Home', '/about': 'About', '/careers': 'Careers', '/compare': 'Compare', '/contact': 'Contact', '/crypto': 'Crypto', '/faq': 'Faq', '/fees': 'Fees',
  '/guide': 'Guide', '/how-it-works': 'HowItWorks', '/in': 'In', '/play': 'Play', '/reviews': 'Reviews', '/search': 'Search', '/spend': 'Spend',
  '/rewards-terms': 'LegalItem', '/cardholder-terms': 'LegalItem', '/freeze-policy': 'LegalItem', '/support': 'LegalItem', '/delete-account': 'LegalItem',
  '/status': 'Status', '/transparency': 'Transparency', '/unsubscribe': 'Unsubscribe'
};

export function routeFor(href: string): Target {
  if (/^(https:\/\/|mailto:|tel:)/.test(href)) return { kind: 'external', url: href };
  const path = (href.split('#')[0] ?? '').replace(/\/+$/, '') || '/';
  const [p, q] = path.split('?') as [string, string | undefined];
  const segs = p.split('/').filter(Boolean), n = segs.length;
  const screen = (name: string): Target => ({ kind: 'screen', name, params: { path: q ? `${p}?${q}` : p } });
  const s0 = segs[0];
  if (STATIC[p]) return screen(STATIC[p]!);
  if (s0 === 'careers' && n === 2) return screen('CareersItem');
  if (s0 === 'legal' && n === 2) return screen('LegalItem');
  if (s0 === 'in' && n === 2) return screen('InItem');
  if (s0 === 'crypto-list' && n === 2) return screen('CryptoListItem');
  if (s0 === 'crypto' && n >= 2) return screen('CryptoItemRest');
  if (s0 === 'compare' && n === 2) return screen('CompareItem');
  if (s0 === 'compare' && n > 2) return screen('CompareItemRest');
  if (s0 === 'alternatives' && n === 2) return screen('AlternativesItem');
  if (s0 === 'alternatives' && n > 2) return screen('AlternativesItemRest');
  if (s0 === 'spend' && n === 2) return screen('SpendItem');
  if (s0 === 'spend' && n === 3) return screen('SpendItemItem');
  if (s0 === 'spend' && n > 3) return screen('SpendItemItemRest');
  if (s0 === 'top-up' && n === 5 && segs[3] === 'from') return screen('TopUpItemItemFromItem');
  return screen('NotFound');
}

/** The path of an opened link: https://piggybank.cards/fees and piggybank://fees both mean /fees. Null for any other address. */
export function pathOfLink(url: string): string | null {
  const m = /^(?:https:\/\/(?:www\.)?piggybank\.cards|piggybank:\/)(\/[^#]*)?(?:#.*)?$/.exec(url) ?? /^piggybank:\/\/([^#]*)/.exec(url);
  if (!m) return null;
  const raw = m[1] ?? '';
  const p = raw.startsWith('/') ? raw : `/${raw}`;
  return /^\/(account|staff|admin|investor|sign-in|partners|fake-issuer|api|go|r)(\/|\?|$)/.test(p) ? null : p;
}
