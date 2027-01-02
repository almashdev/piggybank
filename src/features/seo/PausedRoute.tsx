import Link from 'next/link';
import type { Metadata } from 'next';
import { Shell } from '@/components/site';
import { meta } from '@/features/site/content';
import { pausedNote, type SeoRow } from './page';

/** A coin or network that is paused: the address still answers, offers nothing, and stays out of search until it opens again. */
export const pausedMeta = (r: SeoRow): Metadata => { const n = pausedNote(r); return meta({ title: n.title, path: r.path, noindex: true, description: n.description }); };
export function PausedRoute({ row }: { row: SeoRow }) {
  const n = pausedNote(row);
  return (
    <Shell path={row.path} trail={[['Home', '/'], ['Coins', '/spend'], [n.h1]]} offers={false}>
      <div className="wrap narrow page" data-testid="paused-route">
        <h1>{n.h1}</h1>
        <p className="lead">{n.lead}</p>
        <p>{n.more} Questions? <Link href="/contact">Write to a person</Link>.</p>
        <p className="row">{n.links.map((l) => <Link className="btn" key={l.path} href={l.path}>{l.label}</Link>)}</p>
      </div>
    </Shell>
  );
}
