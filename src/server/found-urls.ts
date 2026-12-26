import 'server-only';
import { comparePage } from '@/features/seo/CompareCoins';
import { cryptoPage } from '@/features/seo/CryptoView';
import { seoWeak } from '@/features/seo/SeoPage';
import { MOD_KEYS, parseMods } from '@/lib/seo-grid/grid';
import { isReviewed, isRestrictedSlug, placeBySlug } from '@/lib/seo-grid/places';
import { found } from './found';
import { restrictedPlaces } from './site-data';

const FAMILY = /^\/(spend|alternatives|compare|crypto|in)\/./;
/** The page is weak, and still answers at this address by itself: none that is gone, moved or written another way, none where the card is
 *  not offered, and none a sitemap lists already. */
async function stands(path: string, cut: ReadonlySet<string>): Promise<boolean> {
  const [, top = '', a = '', ...rest] = path.split('/'), at = rest.lastIndexOf('in');
  if (isRestrictedSlug(top === 'in' ? a : at >= 0 ? rest[at + 1] : null, cut)) return false;
  if (top === 'in') return !rest.length && !!placeBySlug(a) && !isReviewed(a);
  if (top === 'crypto') { const x = await cryptoPage(a, rest); return !!x && !x.indexable && x.path === path; }
  if (top === 'compare' && (a === 'coins' || a === 'networks')) { const x = await comparePage([a, ...rest]); return !!x && !x.indexable && !x.bad && x.path === path; }
  if (top === 'spend') {
    const net = rest[0] && !(MOD_KEYS as readonly string[]).includes(rest[0]) ? rest[0] : undefined, m = parseMods(net ? rest.slice(1) : rest);
    return !!m && (await seoWeak(net ? 'spend_pair' : 'spend_coin', a, net, m)) === path;
  }
  const card = top === 'compare' ? /^(.+)-vs-piggybank$/.exec(a)?.[1] : a, m = parseMods(rest, { cats: false });
  return !!card && !!m && (await seoWeak(top === 'compare' ? 'compare' : 'alternatives', card, undefined, m)) === path;
}
/** The found pages for the sitemap, the most found first. */
export async function foundUrls(): Promise<string[]> {
  const list = (await found.list()).filter((p) => FAMILY.test(p)).slice(0, 1000), cut = await restrictedPlaces(), out: string[] = [];
  for (let i = 0; i < list.length; i += 20) {   // twenty at a time: the database serves people too
    const part = list.slice(i, i + 20), ok = await Promise.all(part.map((p) => stands(p, cut).catch(() => false)));
    out.push(...part.filter((_, n) => ok[n]));
  }
  return out;
}
