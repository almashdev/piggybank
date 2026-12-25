// PiggyBank's tokens, the same values as the site's src/app/globals.css (dark ink, pig pink, coin yellow). The brand is dark
// only, like the site, so the app is dark whatever the phone is set to.
export const colors = { ink: '#FF4FA3', ink2: '#FF7DBB', bg: '#0B0B10', card: '#15151D', surface: '#1E1E29', text: '#F4F3F7', text2: '#B6B3C2', line: 'rgba(244,243,247,0.14)', accent: '#FFD23F', accentInk: '#FFD23F', ok: '#4ADE80', warn: '#FFD23F', bad: '#FF7A7A', onInk: '#14060D' } as const;
export type Colors = { [K in keyof typeof colors]: string };
