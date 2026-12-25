// The one email theme. Every email this business sends uses it: name, colours, logo, sender, footer.
export const BRAND = {
  name: 'PiggyBank',
  site: 'https://piggybank.cards',
  /** served by the site itself (public/email/logo.png): the dark background is part of the picture, so it reads in every mail app's light and dark mode */
  logo: '/email/logo.png',
  ink: '#0b0b10', surface: '#15151d', line: '#2a2a36', text: '#f4f3f7', soft: '#b6b3c2',
  pink: '#ff4fa3', pinkDeep: '#d81b78', coin: '#ffd23f',
  font: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
} as const;
/** `site` is the configured address of this site (APP_URL): every link and the logo use it. */
export interface BrandFacts { site?: string | null; legalEntity?: string | null; postalAddress?: string | null; supportEmail?: string | null; bot?: string | null }
export const SAFE = 'PiggyBank will never ask for your PIN, card security code or Telegram code, and support never messages you first.';
