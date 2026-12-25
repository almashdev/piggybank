import { SITE } from '@/lib/site';
import { pct, type SiteData } from './figures.ts';

// Structured data of the card itself, from the live figures. No rating is given until real reviews exist.
type Node = Record<string, unknown>;
export const cardNode = (d: SiteData | null): Node | null => (d ? {
  '@type': 'PaymentCard', '@id': `${SITE.origin}/#card`, name: 'PiggyBank card', url: `${SITE.origin}/`, category: 'Crypto card', provider: { '@id': `${SITE.origin}/#organization` },
  description: 'A card you top up with crypto, get in a Telegram chat and use where cards are accepted.', feesAndCommissionsSpecification: `${pct(d.fee_bps)} of each top-up. Payments, declined payments, refunds and disputes are free. ${d.fx}`,
  offers: d.tiers.map((t) => ({ '@type': 'Offer', name: t.name, price: ((t.price_cents ?? 0) / 100).toFixed(2), priceCurrency: 'USD', url: `${SITE.origin}/tiers` }))
} : null);
export const howToNode = (name: string, steps: ReadonlyArray<{ title: string; body: string }>): Node => ({ '@type': 'HowTo', name, step: steps.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: s.title, text: s.body })) });
