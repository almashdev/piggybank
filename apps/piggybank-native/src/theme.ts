// PiggyBank's design tokens for the app, the same values as the site's src/app/globals.css (dark ink, pig pink, coin yellow;
// motion 120, 200 and 240 ms with ease-in-out; alpha borders; 44 pt targets). Dark is the brand; light mode keeps the same pink.
export const dark = { ink: '#FF4FA3', ink2: '#FF7DBB', bg: '#0B0B10', card: '#15151D', surface: '#1E1E29', text: '#F4F3F7', text2: '#B6B3C2', line: 'rgba(244,243,247,0.14)', amber: '#FFD23F', amberInk: '#FFD23F', ok: '#4ADE80', warn: '#FFD23F', bad: '#FF6B6B', onInk: '#14060D' };
export const light: typeof dark = { ink: '#D81B78', ink2: '#B3135F', bg: '#FBF8FB', card: '#FFFFFF', surface: '#F3EDF3', text: '#1B1620', text2: '#5D5668', line: 'rgba(27,22,32,0.13)', amber: '#B88700', amberInk: '#6E5000', ok: '#1E7A4A', warn: '#8A5A00', bad: '#B3261E', onInk: '#FFFFFF' };
export type Colors = typeof dark;
export const motion = { t1: 120, t2: 200, t3: 240, stagger: 40 } as const;
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 } as const;
export const radius = { outer: 16, pad: 6, get inner() { return this.outer - this.pad; } };
export const HIT = 44;
/** Text sizes; inputs are 16 or more so iOS never zooms. */
export const type = { small: 13, body: 16, input: 16, h2: 20, h1: 26 } as const;
