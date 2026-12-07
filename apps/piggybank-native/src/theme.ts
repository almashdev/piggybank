import type { BrandTheme } from '@almash/kit/native-app/theme';

// PiggyBank's tokens, the same values as the site's src/app/globals.css (dark ink, pig pink, coin yellow). Dark is the brand.
export const theme: BrandTheme = {
  name: 'PiggyBank',
  dark: { ink: '#FF4FA3', ink2: '#FF7DBB', bg: '#0B0B10', card: '#15151D', surface: '#1E1E29', text: '#F4F3F7', text2: '#B6B3C2', line: 'rgba(244,243,247,0.14)', accent: '#FFD23F', accentInk: '#FFD23F', ok: '#4ADE80', warn: '#FFD23F', bad: '#FF6B6B', onInk: '#14060D' },
  light: { ink: '#D81B78', ink2: '#B3135F', bg: '#FBF8FB', card: '#FFFFFF', surface: '#F3EDF3', text: '#1B1620', text2: '#5D5668', line: 'rgba(27,22,32,0.13)', accent: '#B88700', accentInk: '#6E5000', ok: '#1E7A4A', warn: '#8A5A00', bad: '#B3261E', onInk: '#FFFFFF' }
};
