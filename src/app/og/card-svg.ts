import { PIG } from '../../components/pig-paths.ts';

/** The card as an SVG picture for the share image, in the colours of its tier (public.css draws the same card on the site). */
const LOOK: Readonly<Record<string, { stops: [string, string, string]; hi: string; lo: string; chip: string }>> = {
  piglet: { stops: ['#ff9fcb', '#ff4fa3', '#c4146c'], hi: 'rgba(255,255,255,.5)', lo: 'rgba(120,8,62,.55)', chip: '#ecc968' },
  truffle: { stops: ['#3a333c', '#201c24', '#0d0c10'], hi: 'rgba(255,255,255,.2)', lo: 'rgba(0,0,0,.75)', chip: '#ecc968' },
  vault: { stops: ['#7b808b', '#3b3f48', '#888d98'], hi: 'rgba(255,255,255,.5)', lo: 'rgba(0,0,0,.6)', chip: '#cfd3da' }
};
const LINES = `<path d="${PIG.ears}"/><path d="${PIG.head}"/><path d="${PIG.snout}"/><ellipse cx="88" cy="129" rx="5" ry="9"/><ellipse cx="112" cy="129" rx="5" ry="9"/><circle cx="66" cy="93" r="6"/><circle cx="134" cy="93" r="6"/>`;
export const TIER_LOOKS = Object.keys(LOOK);
export function cardSvg(tier: string): string {
  const c = LOOK[tier] ?? LOOK.piglet!, id = `g-${tier}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="378" viewBox="0 0 600 378"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.stops[0]}"/><stop offset=".45" stop-color="${c.stops[1]}"/><stop offset="1" stop-color="${c.stops[2]}"/></linearGradient><clipPath id="c-${tier}"><rect width="600" height="378" rx="28"/></clipPath></defs>`
    + `<g clip-path="url(#c-${tier})"><rect width="600" height="378" fill="url(#${id})"/><g fill="none" stroke-width="2.6" transform="translate(258 -8) scale(1.98)"><g stroke="${c.lo}" transform="translate(1.6 1.9)">${LINES}</g><g stroke="${c.hi}" transform="translate(-1.1 -1.3)">${LINES}</g></g>`
    + `<rect x="414" y="100" width="84" height="14" rx="7" fill="#08060a"/><rect x="42" y="126" width="72" height="56" rx="11" fill="${c.chip}"/><path d="M42 145h24M42 164h24M90 145h24M90 164h24M66 126v56M90 126v56M66 154h24" stroke="rgba(70,45,0,.5)" stroke-width="2" fill="none"/><rect x="1" y="1" width="598" height="376" rx="27" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="2"/></g></svg>`;
}
/** The flat pig of the header and the icons, with its own size, so every reader can draw it. */
export const pigSvg = (size: number, o: { ground?: string; radius?: number; scale?: number } = {}): string => {
  const k = o.scale ?? 0.78, off = (200 * (1 - k)) / 2, cut = o.ground ?? '#0b0b10';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 200 200">${o.ground ? `<rect width="200" height="200" rx="${o.radius ?? 44}" fill="${o.ground}"/>` : ''}<g transform="translate(${off} ${off + 1}) scale(${k})"><path d="${PIG.ears}" fill="#ff4fa3"/><path d="${PIG.head}" fill="#ff4fa3"/><path d="${PIG.snout}" fill="none" stroke="${cut}" stroke-width="9"/><ellipse cx="88" cy="129" rx="5.5" ry="10" fill="${cut}"/><ellipse cx="112" cy="129" rx="5.5" ry="10" fill="${cut}"/><circle cx="66" cy="93" r="7.5" fill="${cut}"/><circle cx="134" cy="93" r="7.5" fill="${cut}"/><path d="${PIG.slot}" stroke="#ffd23f" stroke-width="11" stroke-linecap="round"/></g></svg>`;
};
