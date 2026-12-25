import { usd } from './format.ts';
import type { Part } from './share.ts';

/** The spending ring (the parts come from share.ts). */
export function Donut({ parts, total }: { parts: Part[]; total: number }) {
  const r = 78, len = 2 * Math.PI * r, sum = Math.max(parts.reduce((a, p) => a + p.cents, 0), 1), gap = parts.length > 1 ? 3 : 0;
  const arcs = parts.map((p, i) => ({ ...p, dash: Math.max((p.cents / sum) * len - gap, 1.5), off: -(parts.slice(0, i).reduce((a, x) => a + x.cents, 0) / sum) * len }));
  return (<svg viewBox="0 0 200 200" role="img" aria-label={`Spending by kind of shop: ${parts.map((p) => `${p.name} ${usd(p.cents)}`).join(', ')}`}>
    <g transform="rotate(-90 100 100)">{arcs.map((a) => <circle key={a.name} cx="100" cy="100" r={r} stroke={a.colour} strokeDasharray={`${a.dash} ${len - a.dash}`} strokeDashoffset={a.off}><title>{`${a.name}: ${usd(a.cents)}`}</title></circle>)}</g>
    <text x="100" y="102">{usd(total)}</text><text x="100" y="122">in total</text></svg>);
}
