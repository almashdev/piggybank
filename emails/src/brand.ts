// The one email theme. Every email this business sends uses it: name, colours, sender, footer.
export const BRAND = {
  name: 'PiggyBank',
  site: 'https://piggybank.cards',
  ink: '#0b0b10', surface: '#15151d', line: '#2a2a36', text: '#f4f3f7', soft: '#b6b3c2',
  pink: '#ff4fa3', pinkDeep: '#d81b78', coin: '#ffd23f',
  font: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
} as const;
export interface BrandFacts { legalEntity?: string | null; postalAddress?: string | null; supportEmail?: string | null; bot?: string | null }
