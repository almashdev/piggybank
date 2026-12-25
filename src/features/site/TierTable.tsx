import { tierRows, type SiteData } from './figures.ts';

/** Every detail of the tiers, one line of three values under each label, so it reads the same at 320 and at 1440 pixels. */
export function TierTable({ d }: { d: SiteData }) {
  return (
    <table className="tt"><caption className="sr">The card tiers, side by side</caption>
      <thead><tr>{d.tiers.map((t) => <th key={t.key} scope="col"><span className={`hs-dot pc--${t.key}`} />{t.name}</th>)}</tr></thead>
      {tierRows(d).map((r) => <tbody key={r.label}><tr><th colSpan={d.tiers.length} scope="rowgroup">{r.label}</th></tr><tr>{r.values.map((v, i) => <td key={i}>{v}</td>)}</tr></tbody>)}
    </table>
  );
}
