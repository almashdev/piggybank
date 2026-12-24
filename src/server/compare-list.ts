import 'server-only';
import { compareBases } from '@/lib/seo-grid/grid';
import { seoHub } from './seo';

/** Every comparison page there is, from the coin and network pages that pass the quality gate: card pages, networks of one coin, coins. */
export interface Compared { path: string; label: string }
export async function compareGroups(): Promise<{ cards: Compared[]; networks: Compared[]; coins: Compared[] }> {
  const hub = await seoHub(), symbol = new Map<string, string>(), net = new Map<string, string>();
  for (const h of hub) { if (h.family === 'spend_coin') symbol.set(h.a, h.label.split(' ')[0]!); if (h.family === 'spend_pair') net.set(`${h.a}/${h.b}`, h.label.split(' on ')[1] ?? h.b!.toUpperCase()); }
  const all = compareBases([...symbol.keys()], hub.filter((h) => h.family === 'spend_pair').map((h) => ({ coin: h.a, network: h.b! })));
  const networks: Compared[] = [], coins: Compared[] = [], S = (c: string) => symbol.get(c) ?? c.toUpperCase();
  for (const path of all) {
    const [, , kind, x, y] = path.split('/');
    if (kind === 'coins') { const [a, b] = x!.split('-vs-') as [string, string]; coins.push({ path, label: `${S(a)} or ${S(b)}` }); }
    else { const [a, b] = y!.split('-vs-') as [string, string]; networks.push({ path, label: `${S(x!)}: ${net.get(`${x}/${a}`)} or ${net.get(`${x}/${b}`)}` }); }
  }
  return { cards: hub.filter((h) => h.family === 'compare' || h.family === 'alternatives').map((h) => ({ path: h.path, label: h.label })), networks, coins };
}
