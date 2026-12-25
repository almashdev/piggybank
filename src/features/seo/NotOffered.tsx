import Link from 'next/link';
import type { Metadata } from 'next';
import { Shell } from '@/components/site';
import { meta } from '@/features/site/content';
import { anyPlace, isRestricted, type WorldPlace } from '@/lib/seo-grid/places';
import { restrictedPlaces } from '@/server/site-data';

/** The place of an address, when the card is not offered there (setting card_restricted_places). Asked before anything else about the
 *  address, so no page for such a place can promise the card. */
export async function restrictedRow(slug: string | null | undefined): Promise<WorldPlace | null> {
  const row = slug ? anyPlace(slug) : null;
  return row && isRestricted(row, await restrictedPlaces()) ? row : null;
}
export const notOfferedMeta = (row: WorldPlace, path: string): Metadata => meta({ title: `PiggyBank and ${row.name}`.slice(0, 46), path, noindex: true, description: `The PiggyBank card is not offered in ${row.name}. See the countries where it is offered, and how to reach a person if you have a question.` });
export function NotOffered({ row, path }: { row: WorldPlace; path: string }) {
  return (
    <Shell path={path} trail={[['Home', '/'], ['Countries', '/in'], [row.name]]} offers={false}>
      <div className="wrap narrow page" data-testid="not-offered">
        <h1>The card is not offered in {row.name}</h1>
        <p className="lead">We cannot open an account for someone who lives there, or send a card to an address there.</p>
        <p>If you moved, or you think this page is wrong about where you live, <Link href="/contact">write to a person</Link>.</p>
        <p><Link className="btn" href="/in">See where it is offered</Link></p>
      </div>
    </Shell>
  );
}
