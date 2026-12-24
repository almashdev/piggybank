import world from './world.json';

// Where visitors are: a dot map drawn here as SVG (no tiles, nothing asked from another site). One pink hue, brighter for more
// visitors; the table beside it holds the exact numbers. Dots: GeoNames city list, CC BY 4.0 (scripts/world-dots.mjs).
const D = world.d as Record<string, number[]>;
const STEPS = ['#8a3560', '#bb4182', '#ff4fa3', '#ffb3d6'];
const names = new Intl.DisplayNames(['en-CA'], { type: 'region' });
export const countryName = (code: string): string => { try { return names.of(code) ?? code; } catch { return code; } };
/** The step of a count: a quarter, half and three quarters of the largest, on a square root scale so one big country does not hide the rest. */
export const step = (n: number, max: number): number => Math.min(STEPS.length - 1, Math.floor(Math.sqrt(n / Math.max(max, 1)) * STEPS.length));
const path = (dots: number[]) => dots.map((i) => `M${(i % world.w) + 0.5} ${Math.floor(i / world.w) + 0.5}h0`).join('');
export function WorldMap({ countries }: { countries: Array<{ code: string; visitors: number }> }) {
  const by = new Map(countries.filter((c) => D[c.code] && c.visitors > 0).map((c) => [c.code, c.visitors])), max = Math.max(1, ...by.values());
  const rest = Object.entries(D).flatMap(([cc, dots]) => (by.has(cc) ? [] : dots));
  return (<figure className="world">
    <svg viewBox={`0 0 ${world.w} ${world.h}`} role="img" aria-label={`World map: visitors from ${by.size} ${by.size === 1 ? 'country' : 'countries'}`} strokeLinecap="round" fill="none">
      <path d={path(rest)} stroke="#3a3a4a" strokeWidth="0.7" />
      {[...by].sort((a, b) => a[1] - b[1]).map(([cc, n]) => <path key={cc} d={path(D[cc]!)} stroke={STEPS[step(n, max)]} strokeWidth="0.95" pointerEvents="stroke"><title>{`${countryName(cc)}: ${n} ${n === 1 ? 'visitor' : 'visitors'}`}</title></path>)}
    </svg>
    <figcaption className="hint"><span className="world__key">Fewer {STEPS.map((c) => <i key={c} style={{ background: c }} />)} more visitors</span> Dots from the <a href="https://www.geonames.org/" rel="noopener noreferrer" target="_blank">GeoNames</a> city list (CC BY 4.0).</figcaption>
  </figure>);
}
