import 'server-only';
import { isoDay } from '@almash/kit/time';
import { call } from '@/lib/db/repo';
import { STEPS } from '@/features/site/content';
import { LEGAL, LEGAL_VERSION, RULES, type LegalDoc } from '@/features/site/legal';
import { STATUS_WORD, statusDate, statusLead, actionsText, attestRows, changeText, feeRows as statusFees, incidentText, monthRow, slaText, ATTEST_NONE, ATTEST_WHAT, MONTH_HEAD, SECURITY_TEXT, WALLETS_LATER, type StatusData, type TransparencyData } from '@/features/site/status';
import { termsData } from './terms';
import { ABOUT, FEES, HOW, paraMd } from '@/features/site/page-text';
import { faqGroups, faqHome, placeNames } from '@/features/site/faq';
import { cap, conciergeExample, conciergePct, feeRows, fillTokens, hours, howToGet, minutesToRead, num, pad3, pct, tierRows, topUp, usd, type SiteData, type Tier } from '@/features/site/figures';
import { ANSWERS, answerPages } from '@/features/site/answers';
import { answerBySlug, answerPath } from '@almash/kit/answers';
import { CONCIERGE, REFER, TIERS, TITLES, VAULT, askAnyCard, conciergeFaq, feeFaq, referFaq, tierFaq, vaultGet } from '@/features/site/product';
import { KEY_PAGES, OFFER_FAMILIES, offerItems, type KeyPage, type KeyPath } from '@/features/site/key-pages';
import { coinAnswer, routesOf } from '@/features/seo/answer';
import { placeSections, routesSection } from '@/features/seo/facts';
import { render } from '@almash/kit/src/guides/markdown.ts';
import { buildPage, linkLabel, pausedNote, type Family, type SeoRow } from '@/features/seo/page';
import { factsSection, linkSection, stepsSection, textSection } from '@/features/seo/viz';
import { FIXED_PAGES } from '@/lib/site';
import { CATEGORIES, USES, catBySlug, usageBySlug } from '@/lib/seo-grid/dims';
import { LETTERS, REASONS, FEATURES, MAJOR, SPEND_SLUG, coinBySlug, cryptoH1, cryptoPath, cryptoText, featureBySlug, allCoins, parseCrypto, reasonBySlug, safeBlocks, coinsByLetter } from '@/lib/seo-grid/crypto';
import { modPath, takesKinds, NO_MODS, parseCompare, parseMods, type Mods } from '@/lib/seo-grid/grid';
import { anyPlace, childrenOf, countries, inGrid, isRestricted, nearby, placeBySlug, placeCtx, type WorldPlace } from '@/lib/seo-grid/places';
import { compareText, gridBlocks, gridFaq, unsafe, variantH1, type Ctx, type Subject } from '@/lib/seo-grid/text';
import { careers, reviewsPublic, seoHub } from './seo';
import { ownFacts, publicSettings } from './public';
import { compareGroups } from './compare-list';
import { restrictedPlaces, siteData, siteGuides } from './site-data';
import { MENU } from '@/components/menu';
import { longDate } from '@/lib/dates';
import { BOOK } from '@/features/calls/words';
import { callBlock, callSlots, readCall } from './calls';
import { playable } from '@/features/play/lanes';
import { learn } from '@/features/learn/server';
import { link, crumbs, texts, htmlBlocks, type Block, type BoardSection, type CardLook, type PageOut, type TopUpIn } from './mobile-public-blocks';

// The public pages of the app (REQ-094): the same data modules the website pages read, written out as blocks. Each builder
// below names the site page it mirrors. A page that does not exist answers status not_found.
const day = longDate;
const HOME: [string, string] = ['Home', '/'];
const page = (path: string, title: string, trail: ReadonlyArray<readonly [string, string?]>, blocks: Block[], noindex = false): PageOut => ({ status: 'ok', path, title, trail: crumbs(trail), blocks, ...(noindex ? { noindex } : {}) });
const head = (kicker: string, h1: string, lead?: string): Block[] => [{ t: 'heading', level: 1, text: h1, ...(kicker ? { kicker } : {}) }, ...(lead ? texts([lead], true) : [])];
const tg: Block = { t: 'cta', kind: 'telegram', label: 'Open the Telegram bot' };
const h2 = (text: string): Block => ({ t: 'heading', level: 2, text });
const steps = (items: ReadonlyArray<{ title: string; body: string }>): Block => ({ t: 'cards', items: items.map((x, i) => ({ n: i + 1, title: x.title, body: x.body })) });
const go = (label: string, path: string): Block => ({ t: 'cta', kind: 'go', label, path });
const tierTable = (d: SiteData): Block => ({ t: 'table', head: ['', ...d.tiers.map((t) => t.name)], rows: tierRows(d).map((r) => [r.label, ...r.values]) });
const feeFacts = (d: SiteData): Block => ({ t: 'facts', rows: feeRows(d) });
/** The site's calculator (features/site/calc.tsx TopUpCalc): the app works it out live, an older app shows the sum for $1,000. */
const quoteFacts = (d: SiteData, x: { assets?: SiteData['assets']; cta?: string } = {}): Block => {
  const q = topUp('target', 100_000, d.fee_bps), calc: TopUpIn = { fee_bps: d.fee_bps, lock_min: d.lock_min, assets: (x.assets ?? d.assets).map(({ symbol, network, label, min, eta }) => ({ symbol, network, label, min, eta })), ...(x.cta ? { cta: x.cta } : {}) };
  return { t: 'facts', rows: [{ label: 'You send crypto worth', value: usd(q.send, true) }, { label: `Our fee, ${pct(d.fee_bps)}`, value: usd(q.fee, true) }, { label: 'On your card', value: usd(q.net, true) }], calc };
};
const tiersIn = (d: SiteData) => d.tiers.map(({ key, name, rate, cap_pts, referral_bps, month_cents }) => ({ key, name, rate, cap_pts, referral_bps, month_cents }));
const rewardsCalc = (d: SiteData, title: string, text: string): Block => ({ t: 'rewards', title, text, tiers: tiersIn(d), point_cents: d.point_cents, fee_bps: d.fee_bps });
/** The card of a tier as a picture; the Vault shows one of the numbers that are open today. */
const cardLook = (d: SiteData, t: Tier): CardLook => { const n = t.key === 'vault' ? d.vault.free[Math.floor(d.vault.free.length / 2)] : undefined; return { key: t.key, name: t.name, serial: n ? pad3(n) : null, line: `${t.design}. ${howToGet(t)}.`,
  facts: [['Points per $1', num(t.rate)], ['Limit a day', usd(t.day_cents)], ['Virtual cards', String(t.virtual_max)], ['First reply', hours(t.support_hours)]] }; };
const picture = (t: Tier | undefined): Block[] => (t ? [{ t: 'card', card: { key: t.key, name: t.name } }] : []);
const coinLinks = (items: Array<{ label: string; path: string; coin?: string }>): Block => ({ t: 'links', items });
/** NotOffered of the site: a place where the card is not offered (setting card_restricted_places). */
const notOffered = (row: WorldPlace, path: string): PageOut => page(path, `PiggyBank and ${row.name}`, [HOME, ['Countries', '/in'], [row.name]], [...head('', `The card is not offered in ${row.name}`, 'We cannot open an account for someone who lives there, or send a card to an address there.'), ...texts([`If you moved, or you think this page is wrong about where you live, ${link('write to a person', '/contact')}.`]), go('See where it is offered', '/in')], true);
/** PausedRoute of the site: a coin or network that is closed for the moment. */
const pausedPage = (r: SeoRow): PageOut => { const n = pausedNote(r); return page(r.path, n.h1, [HOME, ['Coins', '/spend'], [n.h1]], [...head('', n.h1, n.lead), ...texts([`${n.more} Questions? ${link('Write to a person', '/contact')}.`]), ...n.links.map((l) => go(l.label, l.path))], true); };
const near6 = (row: WorldPlace, cut: ReadonlySet<string>, n = 6) => nearby(row, 24).filter((q) => inGrid(q) && !isRestricted(q, cut)).slice(0, n);
const tgAs = (label: string): Block => ({ t: 'cta', kind: 'telegram', label });
const geonames = (kind?: string): Block => ({ t: 'text', muted: true, text: `Place data: ${link('GeoNames', 'https://www.geonames.org')} (CC BY 4.0)${kind === 'neighbourhood' ? `, ${link('OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright')} (ODbL)` : ''}.` });
const NOT_FOUND = (path: string): PageOut => ({ status: 'not_found', path, title: 'Page not found', trail: [], blocks: [] });
/** A legal page as blocks: the same text the website draws (features/site/LegalPage.tsx). */
const legalBlocks = (d: LegalDoc): Block[] => [...head(d.kicker ?? '', d.h1 ?? d.title, d.lead),
  ...d.sections.flatMap((x): Block[] => [{ t: 'heading', level: 2, text: x.h }, ...texts(x.p ?? []), ...(x.rows?.length ? [{ t: 'facts', rows: x.rows } as Block] : []), ...(x.list?.length ? [{ t: 'list', items: x.list } as Block] : [])]),
  ...(d.cta ? [{ t: 'cta', kind: 'go', label: d.cta.label, path: d.cta.path } as Block] : [])];
const factRows = (facts: Array<{ label: string; value: string; source: string; as_of: string }>) => facts.map((f) => ({ label: f.label, value: f.value, note: `${f.source}, ${day(f.as_of.slice(0, 10))}` }));
const SLUG = /^[A-Za-z0-9-]{2,40}$/;

async function seoLoad(family: Family, a: string, b?: string, c?: string): Promise<SeoRow | { redirect: string } | null> {
  if (![a, b, c].every((x) => x === undefined || SLUG.test(x))) return null;
  const r = await call<SeoRow>('seo_page', { p_family: family, p_a: a, p_b: b ?? null, p_c: c ?? null });
  if (r.status === 'redirect' && r.to) return { redirect: r.to };
  return r.status === 'ok' || r.status === 'paused' ? r : null;
}
function gridCtx(m: Mods, cut: ReadonlySet<string>): Ctx | null {
  const row = m.place ? placeBySlug(m.place) : null;
  if (m.place && !row) return null;
  return { cat: catBySlug(m.cat), use: usageBySlug(m.use), place: row ? placeCtx(row, cut) : null };
}
const subjectOf = (family: Family, r: SeoRow): Subject & { title: string } => {
  const sym = r.coin?.symbol ?? '', net = r.network?.name ?? '';
  if (family === 'spend_coin') return { phrase: `spending ${sym}`, short: sym, title: `Spend ${sym} with a card` };
  if (family === 'spend_pair' || family === 'topup') return { phrase: `spending ${sym} on ${net}`, short: `${sym} on ${net}`, title: `Spend ${sym} on ${net} by card` };
  if (family === 'compare') return { phrase: `choosing between ${r.card!.name} and the PiggyBank card`, short: r.card!.name, title: `${r.card!.name} vs PiggyBank card` };
  return { phrase: `looking for an alternative to ${r.card!.name}`, short: r.card!.name, title: `${r.card!.name} alternative: PiggyBank` };
};
const section = (s: ReturnType<typeof textSection>): BoardSection => s as BoardSection;

/** The programmatic family: SeoPage of the site (spend, compare, alternatives, top-up). */
async function seoPage(family: Family, a: string, b?: string, c?: string, mods: Mods = NO_MODS): Promise<PageOut> {
  const r = await seoLoad(family, a, b, c), cut = await restrictedPlaces(), ctx = gridCtx(mods, cut);
  const here = `/${family === 'topup' ? 'top-up' : family === 'spend_coin' || family === 'spend_pair' ? 'spend' : family === 'compare' ? 'compare' : 'alternatives'}`;
  if (r && 'redirect' in r) return { status: 'redirect', path: here, title: '', trail: [], blocks: [], redirect: `${r.redirect}${modPath(mods)}` };
  if (!r || !ctx) return NOT_FOUND(here);
  if (r.status === 'paused') return pausedPage(r);
  const p = buildPage(family, r), sub = subjectOf(family, r), grid = !!(ctx.cat || ctx.use || ctx.place);
  const path = `${r.path}${modPath(mods)}`;
  const extra = grid ? gridBlocks(sub, r.path, ctx) : [], extraFaq = grid ? gridFaq(sub, ctx) : [];
  const faq = [...extraFaq, ...p.faq];
  const trail = grid ? [...p.trail.slice(0, -1), [p.trail[p.trail.length - 1]![0], r.path] as const, ...[ctx.cat?.name, ctx.use?.name, ctx.place?.name].filter((x): x is string => !!x).map((x) => [x] as const)] : p.trail;
  const near = ctx.place ? near6(placeBySlug(ctx.place.slug)!, cut) : [];
  const base = !(ctx.cat || ctx.use || ctx.place);
  const links: Array<{ title: string; items: Array<{ href: string; label: string }> }> = family === 'topup' ? [] : [
    ...(base && takesKinds(family) ? [{ title: 'By kind of spending', items: CATEGORIES.map((x) => ({ href: `${r.path}${modPath({ ...mods, cat: x.slug })}`, label: x.name })) }] : []),
    ...(base ? [{ title: 'By use', items: USES.map((x) => ({ href: `${r.path}${modPath({ ...mods, use: x.slug })}`, label: x.name })) }] : []),
    ...(near.length ? [{ title: `Near ${ctx.place!.name}`, items: near.map((q) => ({ href: `${r.path}${modPath({ ...mods, place: q.slug })}`, label: q.name })) }] : []),
    ...(ctx.place ? [{ title: `In ${ctx.place.name}`, items: [{ href: `/in/${ctx.place.slug}`, label: `The card in ${ctx.place.name}` }] }] : [])
  ];
  const routes = r.coin && family !== 'compare' && family !== 'alternatives' ? routesSection(await siteData(), [r.coin.symbol], r.network ? [r.network.slug] : undefined) : null;
  const board: BoardSection[] = [
    ...extra.map((x, i) => section(textSection(`g${i}`, x.heading, x.paragraphs, 'sparkle'))),
    ...(routes ? [section(routes)] : []),
    ...(p.facts.length > 0 ? [section(factsSection('The numbers', p.facts))] : []),
    ...(r.networks && r.networks.length > 0 ? [section(linkSection('networks', 'Networks', r.networks.map((n) => ({ href: `/spend/${a}/${n.slug}`, label: `${r.coin!.symbol} on ${n.name}` })), 'globe'))] : []),
    ...(p.steps.length > 0 ? [section(stepsSection(p.steps))] : []),
    ...(p.paragraphs.length > 1 ? [section(textSection('know', 'What to know', p.paragraphs.slice(1), 'shield'))] : [])
  ];
  const related: BoardSection[] = [...links.map((l, i) => section(linkSection(`l${i}`, l.title, l.items))), ...(r.links.length > 0 ? [section(linkSection('related', 'Related', r.links.map((l) => ({ href: l.path, label: linkLabel(l) }))))] : [])];
  const h1 = grid ? variantH1(p.h1, ctx) : p.h1;
  return page(path, h1, trail, [
    ...head(p.kicker, h1, p.paragraphs[0]), tgAs('Get the card'),
    { t: 'board', sections: board },
    ...(faq.length ? [{ t: 'faq', items: faq.map((q) => ({ question: q.question, answer: q.answer })) } as Block] : []),
    ...(related.length ? [{ t: 'board', sections: related } as Block] : []),
    ...(r.also && r.also.length > 0 ? texts([`Also searched as: ${r.also.join(', ')}.`]).map((x) => ({ ...x, muted: true }) as Block) : []),
    ...(p.note ? [{ t: 'text', text: p.note, muted: true } as Block] : []),
    ...(ctx.place ? [geonames(ctx.place.kind)] : []),
    { t: 'text', text: `See the full ${link('fees and limits', '/fees')}, or ${link('ask a person', '/contact')}.` }
  ]);
}

/** CompareCoins of the site: /compare/coins/<a>-vs-<b> and /compare/networks/<coin>/<a>-vs-<b>. */
async function compareCoins(segs: string[]): Promise<PageOut> {
  const c = parseCompare(segs); if (!c) return NOT_FOUND('/compare');
  const m = parseMods(c.rest, { cats: false }); if (!m) return NOT_FOUND('/compare');
  const row = m.place ? placeBySlug(m.place) : null; if (m.place && !row) return NOT_FOUND('/compare');
  const cut = await restrictedPlaces(), place = row ? placeCtx(row, cut) : null, use = usageBySlug(m.use);
  const rd = async (family: 'spend_coin' | 'spend_pair', a: string, b?: string) => { const r = await seoLoad(family, a, b); return r && !('redirect' in r) ? r : null; };
  const [x, y] = c.kind === 'coins' ? [await rd('spend_coin', c.a), await rd('spend_coin', c.b)] : [await rd('spend_pair', c.coin!, c.a), await rd('spend_pair', c.coin!, c.b)];
  if (!x || !y) return NOT_FOUND('/compare');
  const shut = [x, y].find((r) => r.status === 'paused'); if (shut) return pausedPage(shut);
  const side = (r: SeoRow, name: string) => ({ name, facts: r.facts, extra: c.kind === 'coins' ? (r.networks ?? []).map((n) => n.name) : [r.coin!.symbol] });
  const text = compareText(c.kind, side(x, c.kind === 'coins' ? x.coin!.symbol : x.network!.name), side(y, c.kind === 'coins' ? y.coin!.symbol : y.network!.name), { use, place }, c.kind === 'networks' ? x.coin!.symbol : '');
  if (unsafe(text.blocks, text.faq)) return NOT_FOUND('/compare');
  const near = place ? near6(placeBySlug(place.slug)!, cut) : [];
  const routes = routesSection(await siteData(), [x.coin!.symbol, y.coin!.symbol], c.kind === 'networks' ? [x.network!.slug, y.network!.slug] : undefined);
  const board: BoardSection[] = [
    ...(routes ? [section(routes)] : []),
    ...[0, 1].map((n) => ({ id: `side-${n}`, heading: text.head[n]!, icon: 'coin', paras: [] as string[], table: { head: ['Item', text.head[n]!], rows: text.rows.map((r) => [r[0]!, r[n + 1]!]) } })),
    ...text.blocks.filter((q) => q.heading).map((q, i) => section(textSection(`b${i}`, q.heading, q.paragraphs, 'gauge'))),
    ...(use ? [section(textSection('use', use.name, [use.plan.join(' ')], 'users'))] : []),
    ...(place ? [section(textSection('place', `In ${place.name}`, [`PiggyBank is offered worldwide${place.kind === 'country' ? `, ${place.label} included${place.except ? ` except ${place.except}` : ''}` : ''}. Ask in the Telegram bot, where our team answers, about anything that depends on your situation.`], 'globe'))] : [])
  ];
  const rel = [{ href: x.path, label: `${x.coin!.symbol}${x.network ? ` on ${x.network.name}` : ''}` }, { href: y.path, label: `${y.coin!.symbol}${y.network ? ` on ${y.network.name}` : ''}` },
    ...(!use && !place ? USES.map((u) => ({ href: `${c.base}${modPath({ cat: null, use: u.slug, place: m.place })}`, label: u.name })) : []),
    ...(place ? [{ href: `/in/${place.slug}`, label: `The card in ${place.name}` }] : []),
    ...(place ? near.map((q) => ({ href: `${c.base}${modPath({ cat: null, use: m.use, place: q.slug })}`, label: q.name })) : [])];
  return page(`${c.base}${modPath(m)}`, text.h1, [HOME, ['Compare', '/compare'], [text.h1]], [
    ...head('', text.h1, text.blocks.find((q) => !q.heading)?.paragraphs[0]), tgAs('Get the card'),
    { t: 'board', sections: board }, { t: 'faq', items: text.faq },
    { t: 'board', sections: [section(linkSection('related', 'Related', rel))] }, ...(place ? [geonames()] : [])
  ]);
}

/** CryptoView of the site: /crypto/<coin>[/<reason>[/<feature>]][/in/<place>]. */
async function cryptoPage(slug: string, rest: string[]): Promise<PageOut> {
  const coin = coinBySlug(slug), m = parseCrypto(rest);
  if (!coin || !m) return NOT_FOUND('/crypto');
  const row = m.place ? placeBySlug(m.place) : null; if (m.place && !row) return NOT_FOUND('/crypto');
  const reason = reasonBySlug(m.reason), feature = featureBySlug(m.feature), cut = await restrictedPlaces(), place = row ? placeCtx(row, cut) : null, d = await siteData(), ans = coinAnswer(coin, d);
  const t = cryptoText(coin, reason, feature, place, ans), blocks = safeBlocks(t.blocks);
  const spend = SPEND_SLUG[coin.slug], hubPaths = new Set((await seoHub().catch(() => [])).filter((h) => h.family === 'spend_coin').map((h) => h.path));
  const spendPath = spend && hubPaths.has(`/spend/${spend}`) ? `/spend/${spend}` : null;
  const path = cryptoPath(coin.slug, m);
  const crumbList: Array<readonly [string, string?]> = [HOME, ['Crypto', '/crypto'], reason || place ? [coin.name, cryptoPath(coin.slug, { reason: null, feature: null, place: null })] : [coin.name]];
  if (reason) crumbList.push(feature || place ? [reason.short, cryptoPath(coin.slug, { reason: reason.slug, feature: null, place: null })] : [reason.short]);
  if (feature) crumbList.push(place ? [feature.short, cryptoPath(coin.slug, { reason: m.reason, feature: m.feature, place: null })] : [feature.short]);
  if (place) crumbList.push([place.name]);
  const near = place ? near6(row!, cut) : [], intro = blocks.find((b) => b.id === 'intro');
  const routes = d && ans?.yes ? routesSection(d, routesOf(coin, d).map((a) => a.symbol)) : null;
  const asOf = '2026-12-06';
  const f = [{ subject: coin.slug, label: 'Name', value: coin.name, source: 'Open token lists', as_of: asOf }, { subject: coin.slug, label: 'Symbol', value: coin.symbol, source: 'Open token lists', as_of: asOf }, ...(coin.networks.length ? [{ subject: coin.slug, label: 'Networks', value: coin.networks.join(', '), source: 'Open token lists', as_of: asOf }] : [])];
  const h1 = cryptoH1(coin, { reason, feature }, place);
  return page(path, h1, crumbList, [
    ...head('', h1), ...(ans ? [{ t: 'heading', level: 3, text: ans.head, coin: coin.symbol, yes: ans.yes } as Block] : []), ...(intro ? texts(intro.paragraphs, true) : []), tgAs('Get the card'),
    ...(!reason && !place && d ? [h2('What it costs'), quoteFacts(d, { assets: ans?.yes ? routesOf(coin, d) : d.assets })] : []),
    { t: 'board', sections: [...(routes ? [section(routes)] : []), section(factsSection(`${coin.name} in the open token lists`, f)), ...blocks.filter((b) => b.id !== 'intro' && b.id !== 'next').map((b) => section(textSection(b.id, b.heading, b.paragraphs))), ...blocks.filter((b) => b.id === 'next').map((b) => section(textSection(b.id, b.heading, b.paragraphs, 'chat')))] },
    { t: 'faq', title: `Questions about ${coin.name}`, items: t.faq },
    { t: 'board', sections: [
      ...(!reason ? [section(linkSection('reasons', 'Why people want a card', REASONS.map((r) => ({ href: cryptoPath(coin.slug, { reason: r.slug, feature: null, place: m.place }), label: r.title }))))] : []),
      ...(reason && !feature ? [section(linkSection('features', 'What the card service gives', FEATURES.map((x) => ({ href: cryptoPath(coin.slug, { reason: reason.slug, feature: x.slug, place: m.place }), label: x.title }))))] : []),
      section(linkSection('related', 'Sourced pages', [...(spendPath ? [{ href: spendPath, label: `${coin.symbol}: the coin page with fees and limits` }] : []), { href: '/spend', label: 'Coins and networks that top up the card' }, { href: '/fees', label: 'Fees and limits' }, ...(place ? [{ href: `/in/${place.slug}`, label: `The card in ${place.name}` }] : []), ...(reason ? [{ href: cryptoPath(coin.slug, { reason: null, feature: null, place: null }), label: `The card with ${coin.name}` }] : [])])),
      ...(near.length ? [section(linkSection('near', `Near ${place!.name}`, near.map((q) => ({ href: cryptoPath(coin.slug, { ...m, place: q.slug }), label: q.name })), 'globe'))] : [])] },
    ...(place ? [geonames(place.kind)] : []),
    { t: 'text', muted: true, text: `${coin.name} is named here only to plan a top-up. This page makes no statement about its price and is not investment advice. ${link('Ask a person', '/contact')}.` }
  ]);
}

/** The three guides after this one, as at the end of the site's guide. */
const nextGuides = <G extends { slug: string }>(all: G[], slug: string): G[] => { const at = all.findIndex((x) => x.slug === slug); return [1, 2, 3].map((n) => all[(at + n) % all.length]!).filter((x, i, xs) => x.slug !== slug && xs.indexOf(x) === i); };
const letterLabel = (l: string) => (l === '0' ? '0 to 9' : l.toUpperCase());
const chips = (items: Array<{ label: string; path: string }>, title?: string): Block => ({ t: 'links', ...(title ? { title } : {}), items });

/** A public page for the app, with "What you get" at its end on the same page families as the site. */
export async function publicPage(segs: string[], query: URLSearchParams): Promise<PageOut> {
  const [p, d] = await Promise.all([sitePage(segs, query), siteData()]);
  if (p.status !== 'ok' || !d || !OFFER_FAMILIES.test(p.path) || p.title.startsWith('PiggyBank and ')) return p;
  return { ...p, blocks: [...p.blocks, h2('What you get'), { t: 'cards', items: offerItems(d).map((o) => ({ title: o.label, body: o.value, path: o.href })) }] };
}
async function sitePage(segs: string[], query: URLSearchParams): Promise<PageOut> {
  const path = `/${segs.join('/')}`.toLowerCase().replace(/\/+$/, '') || '/';
  const [a, b, c, d, ...rest] = segs;
  // no address for a place where the card is not offered can promise the card: the place is asked first (the site does the same)
  const placeSlug = a === 'in' ? b : segs.length > 3 && segs[segs.length - 2] === 'in' ? segs[segs.length - 1] : undefined;
  if (placeSlug) { const row = anyPlace(placeSlug); if (row && isRestricted(row, await restrictedPlaces())) return notOffered(row, `/in/${row.slug}`); }
  switch (a ?? '') {
    case '': {
      const [x, s] = await Promise.all([siteData(), publicSettings()]), q = x ? topUp('target', 100_000, x.fee_bps) : null, ex = x ? conciergeExample(x) : null, cp = x ? conciergePct(x) : null;
      return page('/', 'PiggyBank: the crypto card in Telegram', [], [
        { t: 'hero', kicker: 'Crypto card', title: 'Crypto in. Card out.', em: 'All in one chat.', lead: 'Top up with the crypto you hold, then pay where cards are accepted. You get the card, watch the balance and reach a person in the same Telegram chat.',
          chat: q && x ? [{ who: 'me', text: 'I want $1,000 on my card' }, { who: 'bot', text: `You send ${usd(q.send, true)}. Fee, ${pct(x.fee_bps)}: ${usd(q.fee, true)}. On your card: ${usd(q.net, true)}.` }, { who: 'me', text: 'Sent' }, { who: 'bot', text: `${usd(q.net, true)} is on your card.` }] : [{ who: 'me', text: 'Get my card' }, { who: 'bot', text: 'Here is how to start.' }],
          ...(x ? { cards: x.tiers.map((t) => cardLook(x, t)), quote: { fee_bps: x.fee_bps, lock_min: x.lock_min } } : {}) },
        tgAs('Get the card'), go('How it works', '/how-it-works'),
        ...(x ? [{ t: 'facts', rows: [{ label: 'When you top up', value: pct(x.fee_bps) }, { label: 'When you pay', value: '$0' }, { label: 'Abroad', value: x.fx.replace(/\.$/, '') }] } as Block, h2('See the whole cost before you send'), ...texts([`One fee, taken when you add money. After that, paying, a declined payment, a refund and a dispute are all $0. ${link('Every fee on one page', '/fees')}.`]), quoteFacts(x), ...texts([`Hold another coin? ${link('Find your coin', '/crypto')} and see how to use it.`])] : []),
        h2('From hello to paying, in three steps'), steps(STEPS),
        ...(x ? [h2('Three cards. The fee is the same on each.'), ...texts(['Spend your way up, or pay to skip ahead. What grows is your points, your limits and how fast a person replies.']), { t: 'cards', items: x.tiers.map((t) => ({ title: t.name, meta: howToGet(t), body: `${num(t.rate)} ${t.rate === 1 ? 'point' : 'points'} per $1. Up to ${usd(t.day_cents)} a day. ${t.virtual_max} virtual cards. First reply within ${hours(t.support_hours)}.`, path: t.key === 'vault' ? '/vault' : '/tiers', card: cardLook(x, t),
          ticks: [`${num(t.rate)} ${t.rate === 1 ? 'point' : 'points'} per $1. ${cap(t)}`, `Up to ${usd(t.day_cents)} a day`, `${t.virtual_max} virtual cards${t.disposable ? ', and single-use ones' : ''}`, `First reply within ${hours(t.support_hours)}`] })) } as Block, go('Compare every detail', '/tiers')] : []),
        h2('You hold the switches'), ...texts(['Freeze a card in one tap. Set your own limits, turn off online payments, cash machines or foreign shops, and block a single shop that keeps charging you.']), { t: 'controls' },
        ...(x && ex && cp !== null ? [h2(`Ask for a hotel. Pay ${cp}% less.`), ...texts([`The concierge is a person who books flights, hotels, cars, rides and subscriptions for you, aiming for ${cp}% under the public price. Example: a public price of ${usd(ex.retail)} becomes ${usd(ex.price)}.`]), go('How the concierge works', '/concierge')] : []),
        ...(x ? [rewardsCalc(x, 'Points, with the fee left in', `Every settled purchase earns points worth ${x.point_cents} cents each on your card. Set your own spending and see what is left after the top-up fee.`), go('Friends earn you a share of what they spend, too', '/refer'),
          h2('What we put in writing'), ...texts([`These are the same numbers our team works to. ${link('See how we did last month', '/transparency')}.`]), { t: 'facts', rows: [{ label: 'The first reply from a person, by tier', value: `${hours(Math.min(...x.tiers.map((t) => t.support_hours)))} to ${hours(Math.max(...x.tiers.map((t) => t.support_hours)))}` }, { label: 'To dispute a settled payment', value: `${x.dispute_days} days` }, { label: 'Notice if the card program ever closed', value: `${x.wind_down_days} days` }, { label: 'Then, to take your balance out', value: `${x.wind_down_months} months` }] } as Block, ...texts([x.custody])] : []),
        h2('Before you start'), { t: 'faq', items: faqHome(x) }, go('All questions', '/faq'),
        h2('Say hello to the bot'), ...texts([`It shows each step, and a person is in the same chat when you want one.${x?.restricted.length ? ` The card is offered worldwide, except ${placeNames(x.restricted)}.` : ''}`], true), tgAs('Get the card'),
        ...(s.games_on ? [go(s.game_title || 'Play for a welcome prize', '/play')] : []),
        { t: 'heading', level: 3, text: 'Prefer email?' }, ...texts(['Leave your address and a person will write back.']).map((q2) => ({ ...q2, muted: true }) as Block), { t: 'form', form: 'lead' }
      ]);
    }
    case 'tiers': case 'vault': case 'concierge': case 'refer': {
      if (b) return NOT_FOUND(path);
      const x = await siteData(), key = `/${a}` as '/tiers' | '/vault' | '/concierge' | '/refer', title = TITLES[key].title;
      if (key === '/tiers') return page(path, title, [HOME, ['Tiers and rewards']], [...head('', TIERS.h1, x ? TIERS.lead(x) : undefined), tgAs('Get the card'), ...(x ? [{ t: 'cards', items: x.tiers.map((t) => ({ title: t.name, meta: howToGet(t), card: { key: t.key, name: t.name } })) } as Block, h2('Every detail, side by side'), tierTable(x),
        rewardsCalc(x, 'What your points are worth', 'Set your spending and your tier. The top-up fee is counted, so the answer is the real one.'), h2('About tiers and points'), { t: 'faq', items: tierFaq(x) } as Block, go('The numbered Vault card', '/vault')] : [])]);
      if (key === '/vault') return page(path, title, [HOME, ['Tiers', '/tiers'], ['Vault']], [...head('', x && x.vault.total !== 100 ? `${num(x.vault.total)} cards. Yours has a number.` : VAULT.h1, VAULT.lead), tgAs('Ask for a number'), ...(x ? [...(x.vault.total > 0 ? [{ t: 'numbers', name: 'Vault', free: x.vault.free, total: x.vault.total } as Block] : [{ t: 'facts', rows: [{ label: 'Numbers open today', value: `${num(x.vault.left)} of ${num(x.vault.total)}` }] } as Block]), h2('What comes with it'), { t: 'cards', items: VAULT.points(x).map(([k, v]) => ({ title: k, body: v })) } as Block, h2('Two ways to get one'), ...texts([vaultGet(x)])] : []), go('Compare the tiers', '/tiers')]);
      if (key === '/concierge') { const ex = x ? conciergeExample(x) : null; return page(path, title, [HOME, ['Concierge']], [...head('', CONCIERGE.h1, x && !x.concierge_on ? `${CONCIERGE.lead} ${CONCIERGE.closed}` : CONCIERGE.lead), tgAs(x && !x.concierge_on ? 'Ask a question in the bot' : 'Ask in the bot'), ...(ex ? [{ t: 'facts', rows: [{ label: 'Example: public price, hotel, 3 nights', value: usd(ex.retail) }, { label: 'Your price', value: usd(ex.price), note: 'Nothing is charged until you accept.' }] } as Block] : []), h2('What you can ask for'), { t: 'list', items: [...CONCIERGE.covers] }, ...(x ? [h2('How a request goes'), steps(CONCIERGE.steps(x)), ...(x.offers.length ? [h2('Open offers today'), { t: 'cards', items: x.offers.map((o) => ({ title: o.title, body: o.summary, meta: o.business })) } as Block] : []), h2('Before you ask'), { t: 'faq', items: conciergeFaq(x) } as Block] : [])]); }
      return page(path, title, [HOME, ['Refer a friend']], [...head('', REFER.h1, REFER.lead), tgAs('Get your link'), ...(x ? [{ t: 'facts', rows: x.tiers.map((t) => ({ label: t.name, value: pct(t.referral_bps) })) } as Block, { t: 'share', title: 'Work out your share', tiers: tiersIn(x) } as Block, h2('How it runs'), steps(REFER.steps(x)), h2('Plain answers'), { t: 'faq', items: referFaq(x) } as Block] : [])]);
    }
    case 'non-kyc-crypto-card': case 'virtual-crypto-card': case 'crypto-debit-card': case 'physical-card': case 'licensing': {
      if (b) return NOT_FOUND(path);
      const [x, calls] = await Promise.all([siteData(), a === 'licensing' ? callSlots() : null]), k: KeyPage = KEY_PAGES[path as KeyPath], doc = x ? k.doc(x) : null;
      return page(path, k.title, [HOME, [k.name]], [...head('', doc?.h1 ?? k.empty.h1, doc?.lead ?? k.empty.lead), tgAs(doc?.cta ?? 'Open the bot'), ...picture(doc?.card === undefined ? undefined : x?.tiers[doc.card]),
        ...(doc?.sections ?? []).flatMap((y): Block[] => [h2(y.h), ...(y.text ? texts([y.text]) : []), ...(y.rows ? [{ t: 'facts', rows: y.rows } as Block] : []), ...(y.ticks ? [{ t: 'list', items: y.ticks } as Block] : []), ...(y.steps ? [steps(y.steps)] : []),
          ...(y.table ? [{ t: 'table', head: y.table.head, rows: y.table.rows } as Block] : []), ...(y.link ? [go(y.link.label, y.link.href)] : [])]),
        ...(doc ? [h2('Short answers'), { t: 'faq', items: doc.faq } as Block] : []), ...(a === 'licensing' ? [...(calls?.on ? [h2(BOOK.h), ...texts([BOOK.text(calls.minutes)]), { t: 'call', minutes: calls.minutes, slots: calls.slots } as Block] : []), h2('Tell us about your business'), ...texts(['What you offer, and where your customers are. A person writes back by email.']), { t: 'form', form: 'contact', as: 'licensing' } as Block] : [])]);
    }
    case 'answers': {
      const all = answerPages(await siteData());
      if (!b) return page(path, ANSWERS.title, [HOME, ['Answers']], [...head('', ANSWERS.h1, ANSWERS.lead), { t: 'cards', items: all.map((q) => ({ title: q.question, body: q.answer, path: answerPath(q) })) },
        ...texts([`Something else? The ${link('questions page', '/faq')} has more short answers, and the ${link('guides', '/guides')} go deeper.`]), tgAs('Ask a person in the bot')]);
      const q = answerBySlug(all, b); if (!q || c) return NOT_FOUND(path);
      const at = all.indexOf(q), [first, ...more] = q.links;
      return page(path, q.question, [HOME, ['Answers', '/answers'], [q.question]], [...head('', q.question, q.answer), ...(first ? [go(first[0], first[1])] : []),
        ...q.parts.flatMap((y): Block[] => [h2(y.heading), ...(y.text ? texts([y.text]) : []), ...(y.points?.length ? [{ t: 'list', items: [...y.points] } as Block] : []), ...(y.steps?.length ? [{ t: 'list', items: [...y.steps], ordered: true } as Block] : [])]),
        h2('Go further'), chips(more.map(([label, href]) => ({ label, path: href }))), h2('More answers'), chips([1, 2, 3, 4].map((n) => all[(at + n) % all.length]!).map((y) => ({ label: y.question, path: answerPath(y) }))), tgAs('Ask a person in the bot')]);
    }
    case 'guides': {
      const [all, x] = await Promise.all([siteGuides(), siteData()]);
      if (!b) return page(path, TITLES['/guides'].title, [HOME, ['Guides']], [...head('', 'Guides', `One question each, answered in a few minutes. For taps and buttons inside the bot, see the ${link('cardholder guide', '/guide')}.`), { t: 'cards', items: all.map((g) => ({ title: g.title, body: g.description, meta: `${minutesToRead(g.body_md)} min read. Updated ${day(g.updated_at)}`, path: `/guides/${g.slug}` })) }]);
      const g = all.find((y) => y.slug === b); if (!g || c) return NOT_FOUND(path);
      return page(path, g.title, [HOME, ['Guides', '/guides'], [g.title]], [...head('', g.title, g.description), { t: 'text', muted: true, text: `${minutesToRead(g.body_md)} min read. Written ${day(g.published_at)}${isoDay(g.updated_at) !== isoDay(g.published_at) ? `, updated ${day(g.updated_at)}` : ''}` }, ...(x ? htmlBlocks(render(fillTokens(g.body_md, x)).html) : []), tgAs('Ask a person in the bot'), ...(all.length > 1 ? [h2('Read next'), chips(nextGuides(all, g.slug).map((y) => ({ label: y.title, path: `/guides/${y.slug}` })))] : [])]);
    }
    case 'about': return page(path, ABOUT.title, [HOME, ['About']], [
      ...head('', ABOUT.h1, ABOUT.lead),
      ...ABOUT.sections.flatMap((x): Block[] => [{ t: 'heading', level: 2, text: x.h2 }, ...texts(x.paras.map(paraMd))]), tg]);
    case 'how-it-works': return page(path, HOW.title, [HOME, ['How it works']], [
      ...head('', HOW.h1, HOW.lead), tgAs('Open the bot'), ...picture((await siteData())?.tiers[0]), h2('Three steps'),
      { t: 'cards', items: STEPS.map((x, i) => ({ n: i + 1, title: x.title, body: x.body })) },
      { t: 'heading', level: 2, text: HOW.checkHeading },
      { t: 'list', items: HOW.checks.map(paraMd) },
      ...texts([paraMd(HOW.outro)]),
      h2('After that, it is yours to run'), ...texts([`Freeze the card, set limits, turn cash machines or online payments off, and open more virtual cards when you need them. Try the switches here; the real ones are in the bot and in your account. ${link('Read the cardholder guide', '/guide')}.`]), { t: 'controls' }]);
    case 'faq': { const x = await siteData(); return page(path, 'PiggyBank card questions and answers', [HOME, ['Questions']], [
      ...head('', 'Questions, with plain answers'), ...faqGroups(x).flatMap((g): Block[] => [h2(g.title), { t: 'faq', items: g.items }]),
      h2('Something else?'), ...texts([`Choosing a card? Read the ${link('ten answers', '/answers')} people look for. The ${link('guides', '/guides')} go deeper, and our team replies in the bot. You can ask for a person at any time.`]), tg]); }
    case 'fees': {
      const [facts, x] = await Promise.all([ownFacts(), siteData()]);
      return page(path, FEES.title, [HOME, ['Fees and limits']], [
        ...head('', x ? `${pct(x.fee_bps)} when you top up. $0 after that.` : FEES.h1, x ? FEES.lead : FEES.emptyText),
        ...(x ? [quoteFacts(x, { cta: FEES.cta }), h2('Every price there is'), feeFacts(x), h2('Spending limits by tier'), { t: 'table', head: ['Tier', 'One payment', 'A day', 'A month'], rows: x.tiers.map((t) => [t.name, usd(t.tx_cents), usd(t.day_cents), usd(t.month_cents)]) } as Block, ...texts([`You can set lower limits for each card. ${link('Compare the tiers in full', '/tiers')}.`])] : []),
        h2(FEES.costsHeading), ...texts(FEES.costs.map(paraMd)),
        ...(facts.length ? [h2(FEES.factsHeading), { t: 'facts', rows: factRows(facts) } as Block] : []),
        ...(x ? [h2('About the fee'), { t: 'faq', items: feeFaq(x) } as Block] : []), tgAs(FEES.cta)]);
    }
    case 'legal': {
      const dd = LEGAL[b ?? '']; if (!dd) return NOT_FOUND(path);
      return page(path, dd.title, [HOME, [dd.title]], legalBlocks({ kicker: `Version of ${LEGAL_VERSION}`, ...dd }));
    }
    case 'rewards-terms': case 'cardholder-terms': case 'freeze-policy': case 'support': case 'delete-account': {
      const r = RULES[path]; if (!r || b) return NOT_FOUND(path);
      const t = await termsData();
      return page(path, r.title, [HOME, [r.name]], t ? legalBlocks(r.doc(t)) : [...head('', r.name), { t: 'heading', level: 2, text: 'This page is loading slowly' }, ...texts(['Try again in a minute, or ask in the bot.']), tgAs('Ask the bot')]);
    }
    case 'contact': {
      const s = await publicSettings();
      return page(path, 'Contact the PiggyBank team', [HOME, ['Contact']], [
        ...head('', 'Talk to us'),
        ...(query.get('bot') === 'soon' ? [{ t: 'note', kind: 'warn', text: 'The Telegram bot link is being set up. Leave your email here and we will write to you.' } as Block] : []),
        ...texts(['The Telegram bot is the fastest way. Your message lands in our team inbox and our team replies in the same chat. Simple questions may get an automated answer first, and you can ask for a person at any time.'], true), tg,
        ...(s.support_email ? [{ t: 'text', text: `Email: ${link(s.support_email, `mailto:${s.support_email}`)}` } as Block] : []),
        { t: 'heading', level: 2, text: 'Or write by email' }, { t: 'form', form: 'contact' }]);
    }
    case 'careers': {
      const jobs = await careers();
      if (!b) return page(path, 'Careers at PiggyBank', [HOME, ['Careers']], [...head('', 'Work with PiggyBank', 'We are a small remote team. Our customers reach us in Telegram, and we answer like people.'),
        ...(jobs.length ? [{ t: 'cards', items: jobs.map((j) => ({ title: j.title, meta: [j.team, j.location, j.kind].filter(Boolean).join(' · '), body: j.summary, path: `/careers/${j.slug}` })) } as Block] : [{ t: 'heading', level: 2, text: 'No open roles today' } as Block, ...texts(['New roles are posted on this page first.'])])]);
      const j = jobs.find((x) => x.slug === b); if (!j) return NOT_FOUND(path);
      return page(path, j.title, [HOME, ['Careers', '/careers'], [j.title]], [...head([j.team, j.location, j.kind].filter(Boolean).join(' · '), j.title, j.summary), ...texts(j.body.split(/\n{2,}/).filter(Boolean)), { t: 'heading', level: 2, text: 'Apply' }, { t: 'form', form: 'apply', slug: j.slug }]);
    }
    case 'status': {
      if (b) return NOT_FOUND(path);
      const s = await call<StatusData>('status_public').catch(() => null);
      return page(path, 'PiggyBank service status', [HOME, ['Service status']], [
        ...head('Service status', 'Is PiggyBank working?'),
        ...(!s ? <Block[]>[{ t: 'heading', level: 2, text: 'Status is loading slowly' }, ...texts(['We could not read the live status just now. If something is not working, message the bot and our team will tell you.'])] : <Block[]>[
          ...texts([statusLead(s)], true),
          { t: 'text', muted: true, text: s.at ? `Checked every few minutes. Last check ${statusDate(s.at)} (Toronto time).` : 'The first check has not run yet.' },
          ...s.components.map((x) => ({ t: 'status', name: x.name, state: x.status, word: STATUS_WORD[x.status] ?? x.status, uptime: x.uptime_90d, days: x.days.slice(-90).map((q) => q.ok) }) as Block),
          { t: 'heading', level: 2, text: 'Incidents in the last 90 days' },
          ...(s.incidents.length ? s.incidents.map((i) => ({ t: 'cards', items: [{ title: i.title, meta: `${i.component} · ${i.status === 'resolved' ? `resolved ${statusDate(i.resolved_at ?? i.started_at)}` : i.status} · started ${statusDate(i.started_at)}`, body: i.updates.map((u) => `${statusDate(u.at)}: ${u.body}`).join('\n') }] }) as Block) : [{ t: 'text', muted: true, text: 'No incidents in the last 90 days.' } as Block])]),
        ...texts([`See also ${link('transparency numbers', '/transparency')}.${s?.channel ? ` Incidents are also posted in ${link('our Telegram channel', `https://t.me/${s.channel}`)}.` : ''}`]),
        { t: 'status_updates', title: 'Get told when something breaks', text: 'An email when an incident starts, when there is news about it, and when it ends.' }, tgAs('Ask the bot')]);
    }
    case 'transparency': {
      const x = await call<TransparencyData>('transparency_public').catch(() => null);
      const body: Block[] = !x ? [{ t: 'heading', level: 2, text: 'The numbers are loading slowly' }, ...texts(['Try again in a minute, or ask in the bot.'])] : [
        { t: 'heading', level: 2, text: 'Fees: the whole list' },
        { t: 'facts', rows: statusFees(x) },
        { t: 'heading', level: 2, text: 'Where the money is' }, ...texts([x.custody]),
        ...(x.wallets ? [...texts(['Our deposit wallets, for anyone to check on chain:']), { t: 'mono', text: x.wallets } as Block] : [{ t: 'text', muted: true, text: WALLETS_LATER } as Block]),
        { t: 'heading', level: 2, text: 'Monthly balance statement' }, ...texts([ATTEST_WHAT]),
        ...(x.attestations.length ? x.attestations.flatMap((a): Block[] => [{ t: 'facts', rows: attestRows(a) }, ...(a.file ? texts([link('Download the document', `/transparency/statement/${a.month.slice(0, 7)}`)]) : [])]) : [{ t: 'text', muted: true, text: ATTEST_NONE } as Block]),
        { t: 'heading', level: 2, text: 'When we act on an account' }, ...texts([actionsText(x), `The rules are on the ${link('account actions page', '/freeze-policy')}. Extra checks happen only after a flagged top-up, dispute abuse, an issuer request or a legal order.`]),
        { t: 'table', head: MONTH_HEAD, rows: x.months.map(monthRow) }, { t: 'text', muted: true, text: 'First answer and decision are the middle value of the month: half were faster.' },
        { t: 'heading', level: 2, text: 'Support times we hit' }, { t: 'list', items: x.sla.map(slaText) },
        { t: 'heading', level: 2, text: 'Incident log' }, ...(x.incidents.length ? [{ t: 'list', items: x.incidents.map(incidentText) } as Block] : [{ t: 'text', muted: true, text: 'No incidents in the last 12 months.' } as Block]),
        { t: 'heading', level: 2, text: 'If we ever close' }, ...texts([`You get ${x.wind_down_days} days of notice, and balances stay withdrawable for ${x.wind_down_months} months.`]),
        { t: 'heading', level: 2, text: 'Security' }, ...texts([`${SECURITY_TEXT} Report a security problem to ${x.security_contact}.${x.last_pentest ? ` Last outside security test: ${x.last_pentest}.` : ''}`]),
        { t: 'heading', level: 2, text: 'Changes to points, fees and tiers' }, ...texts([`A change that is worse for you starts ${x.notice_days} days after we tell you. The ${link('points terms', '/rewards-terms')} hold the rules of today.`]), ...(x.terms.length ? [{ t: 'list', items: x.terms.map((q) => `${day(q.at)}: ${changeText(q)}`) } as Block] : [{ t: 'text', muted: true, text: 'No changes since launch.' } as Block])];
      return page(path, 'PiggyBank transparency', [HOME, ['Transparency']], [...head('Transparency', 'The numbers behind the card'), ...body, ...texts([`See the live ${link('service status', '/status')} and the ${link('fee schedule', '/fees')}.`]), tgAs('Ask the bot')]);
    }
    case 'reviews': {
      const r = await reviewsPublic(5_000);
      return page(path, 'PiggyBank reviews from cardholders', [HOME, ['Reviews']], [
        ...head('', 'What cardholders wrote', 'Only a cardholder with a paid order can leave a review, one per order. We show them as written. A person on our team reads each one before it appears.'),
        ...(r.count === 0 ? [{ t: 'heading', level: 2, text: 'No reviews yet' } as Block, ...texts(['When cardholders review their orders, the reviews appear here. We never write our own.'])]
          : [{ t: 'text', text: `${r.average} out of 5, from ${r.count} ${r.count === 1 ? 'review' : 'reviews'}.` } as Block, ...r.items.map((x) => ({ t: 'review', rating: x.rating, body: x.body, meta: `${x.offer} at ${x.business} · ${day(x.at)}`, reply: x.reply }) as Block)]),
        { t: 'heading', level: 2, text: 'Questions about the card?' }, tg]);
    }
    case 'search': return page(path, 'Search PiggyBank', [HOME, ['Search']], [...head('', 'Search this site'), { t: 'search' }, { t: 'heading', level: 2, text: 'Rather ask a person?' }, tg], true);
    case 'play': {
      const [g, x] = await Promise.all([call<{ on: boolean; title: string; prizes: string[] }>('game_state').catch(() => ({ on: false, title: '', prizes: [] as string[] })), siteData()]);
      const routes = (x?.assets ?? []).map((q) => ({ symbol: q.symbol, network: q.network, label: q.label }));
      return page(path, 'PiggyBank games', [HOME, ['Games']], [
        ...(g.on ? <Block[]>[...head('', g.title), ...texts(['One play per person. Guess how many cookies are in the glass pig. Every guess wins one of these prizes, and the code arrives by email.'], true),
          { t: 'game', title: g.title, prizes: g.prizes }, { t: 'text', muted: true, text: 'The draw is made on our server and each prize has a fixed chance. We use your email to send the code and to reply if you write to us.' }] : []),
        ...(playable(routes) ? <Block[]>[{ t: 'lanes', title: 'Right network', text: `A free game, no prize and no email. It teaches the one mistake worth avoiding: ${link('sending on the wrong network', '/guides/sent-on-the-wrong-network')}.`, routes }] : []),
        ...(g.on ? [] : texts(['The prize draw is closed right now. Your card is in the bot either way.'])), tgAs('Get the card')]);
    }
    case 'guide': {
      const g = await learn.publicGuide('cardholder').catch(() => null);
      if (!g) return NOT_FOUND(path);
      return page(path, 'Cardholder guide to the PiggyBank card', [HOME, ['Cardholder guide']], [...head('Guide', g.title, g.blurb),
        ...g.sections.flatMap((s) => [{ t: 'heading', level: 2, text: s.title } as Block, ...(s.blurb ? [{ t: 'text', muted: true, text: s.blurb } as Block] : []), ...htmlBlocks(s.html)]), tg]);
    }
    // the private page of a booked call (the link in its email opens the app)
    case 'call': { const k = b && !c ? await readCall(b) : null; return k ? page(path, 'Your call', [HOME, ['Licensing', '/licensing'], ['Your call']], [{ t: 'heading', level: 1, text: k.name ? `A call for ${k.name}` : 'Your call' }, await callBlock(k)], true) : NOT_FOUND('/call'); }
    case 'unsubscribe': return page(path, 'Unsubscribe', [HOME, ['Unsubscribe']], [...head('Email', 'Unsubscribe')], true);
    case 'crypto': {
      if (!b) return page(path, 'Spend Crypto With a Card, by Coin', [HOME, ['Find your coin']], [
        ...head('', 'Can I spend my coin?', `Look it up. Each page says whether the coin tops up the card today, and what to do if it does not. We list ${allCoins().length.toLocaleString('en-US')} coins and tokens.`), { t: 'coin_search' },
        { t: 'heading', level: 2, text: 'The ones most people hold' }, coinLinks(MAJOR.map((s) => coinBySlug(s)).filter((x) => !!x).map((x) => ({ label: x!.name, path: `/crypto/${x!.slug}`, coin: x!.symbol }))),
        { t: 'heading', level: 2, text: 'Every coin, by first letter' }, chips(LETTERS.map((l) => ({ label: letterLabel(l), path: `/crypto-list/${l}` }))), ...texts([`The full list of coins and networks that top up the card is on ${link('coins and networks', '/spend')}.`]), tg]);
      return cryptoPage(b, [c, d, ...rest].filter((x): x is string => !!x));
    }
    case 'crypto-list': {
      const l = b ?? ''; if (!LETTERS.includes(l)) return NOT_FOUND(path);
      return page(path, `Crypto Coins Starting With ${letterLabel(l)}`, [HOME, ['Crypto', '/crypto'], [letterLabel(l)]], [...head('', `Coins starting with ${letterLabel(l)}`), chips(coinsByLetter(l).map((x) => ({ label: x.name, path: `/crypto/${x.slug}` })))]);
    }
    case 'spend': {
      if (!b) {
        const [x, hub] = await Promise.all([siteData(), seoHub()]), list = hub.filter((h) => h.family === 'spend_coin' || h.family === 'spend_pair'), assets = x?.assets ?? [];
        return page(path, 'Coins and networks for the card', [HOME, ['Coins and networks']], [...head('', 'What tops up the card', assets.length ? `${new Set(assets.map((q) => q.symbol)).size} coins. The fee is ${pct(x!.fee_bps)} on every one. Match the coin and the network in your wallet before you send.` : 'The bot shows the coins and networks that are open today.'),
          ...(assets.length ? [{ t: 'facts', rows: assets.map((q) => ({ label: `${q.symbol} on ${q.label}`, value: q.eta, note: `From ${q.min} ${q.symbol}`, coin: q.symbol })) } as Block] : []),
          h2('Hold something else?'), ...texts([`Swap it into one of these in your wallet or exchange first. ${link('Find your coin', '/crypto')} to see how, or read ${link('which network to use', '/guides/which-network-to-use')}.`]),
          ...(list.length ? [h2('More about each route'), chips(list.map((h) => ({ label: h.label, path: h.path })))] : []), go('Compare two networks or two coins', '/compare'), tg]);
      }
      if (!c) return seoPage('spend_coin', b);
      const coinPage = ['at', 'for', 'in'].includes(c);
      if (coinPage) { const m = parseMods([c, d, ...rest].filter((x): x is string => !!x)); return m ? seoPage('spend_coin', b, undefined, undefined, m) : NOT_FOUND(path); }
      const m = parseMods([d, ...rest].filter((x): x is string => !!x)); return m ? seoPage('spend_pair', b, c, undefined, m) : NOT_FOUND(path);
    }
    case 'top-up': return segs.length === 5 && d === 'from' && b && c ? seoPage('topup', b, c, rest[0]) : NOT_FOUND(path);
    case 'compare': {
      if (!b) {
        const [x, g] = await Promise.all([siteData(), compareGroups()]), list = (title: string, items: Array<{ path: string; label: string }>): Block[] => (items.length ? [h2(title), chips(items)] : []);
        return page(path, TITLES['/compare'].title, [HOME, ['Compare']], [...head('', 'Nine questions for any crypto card', 'Put them to every card you look at, ours included. Our answers are here, each with the page that backs it up.'),
          ...(x ? [{ t: 'cards', items: askAnyCard(x).map((q, i) => ({ n: i + 1, title: q.ask, body: q.ours, path: q.href })) } as Block] : []),
          ...list('PiggyBank beside other cards', g.cards), ...list('Which network for the same coin?', g.networks), ...list('Which coin to top up with?', g.coins), h2('Ask us the tenth'), ...texts(['Our team answers in the bot.']), tg]);
      }
      if (b === 'coins' || b === 'networks') return compareCoins(segs.slice(1));
      const card = /^(.+)-vs-piggybank$/i.exec(b)?.[1]; if (!card) return NOT_FOUND(path);
      const m = parseMods(segs.slice(2), { cats: false }); return m ? seoPage('compare', card, undefined, undefined, m) : NOT_FOUND(path);
    }
    case 'alternatives': {
      if (!b) return NOT_FOUND(path);
      const m = parseMods(segs.slice(2), { cats: false }); return m ? seoPage('alternatives', b, undefined, undefined, m) : NOT_FOUND(path);
    }
    case 'in': {
      if (!b) {
        const cut = await restrictedPlaces(), cs = countries(cut);
        return page(path, 'The card by country', [HOME, ['Countries']], [...head('', 'The card by country', `PiggyBank is offered worldwide${cut.size ? `, except in ${placeNames([...cut])}` : ''}. Rules on crypto and cards differ, so check the ones where you live.`),
          { t: 'board', sections: [{ id: 'countries', heading: 'Countries', icon: 'globe', paras: [], stats: [{ value: String(cs.length), label: 'Countries with a page', key: true }], links: cs.map((x) => ({ href: `/in/${x.slug}`, label: x.name })) }] },
          { t: 'text', muted: true, text: `Place data: ${link('GeoNames', 'https://www.geonames.org')} (CC BY 4.0).` }, tg]);
      }
      const row = placeBySlug(b); if (!row) return NOT_FOUND(path);
      const cut = await restrictedPlaces(), p = placeCtx(row, cut), kids = childrenOf(row, 30).filter((q) => !isRestricted(q, cut)), near = near6(row, cut, 8);
      const [x, hub, compared] = await Promise.all([siteData(), seoHub().catch(() => []), compareGroups().catch(() => ({ cards: [], networks: [], coins: [] }))]);
      const bases = { spend: hub.filter((h) => h.family === 'spend_coin' || h.family === 'spend_pair'), compare: [...compared.cards, ...compared.networks, ...compared.coins] };
      const sections: BoardSection[] = [
        ...(placeSections(x, bases, { slug: row.slug, name: p.name, country: row.country }) as BoardSection[]),
        ...(kids.length ? [{ id: 'inside', heading: `Places in ${p.name}`, icon: 'pin', paras: [], links: kids.map((q) => ({ href: `/in/${q.slug}`, label: q.name })) }] : []),
        ...(near.length ? [{ id: 'near', heading: `Near ${p.name}`, icon: 'route', paras: [], links: near.map((q) => ({ href: `/in/${q.slug}`, label: q.name })) }] : [])];
      return page(path, `The PiggyBank card in ${p.label}`, [HOME, ['Countries', '/in'], [p.name]], [
        ...head('', `The PiggyBank card in ${p.label}`, `PiggyBank is offered worldwide${p.kind === 'country' ? `, and that includes ${p.label}${p.except ? `, except ${p.except}` : ''}` : ''}. Nothing here is a statement about the rules, taxes or reporting duties where you live.`), tgAs('Get the card'),
        { t: 'board', sections }, ...(p.parent ? [{ t: 'text', muted: true, text: `Part of ${link(p.parent.name, `/in/${p.parent.slug}`)}.` } as Block] : []), geonames(row.feature)]);
    }
    default: {
      // [...rest] of the site: a saved redirect answers 301 or 302; everything else is a 404
      if (path.length > 300 || !/^\/[a-z0-9/_.-]*$/.test(path)) return NOT_FOUND(path);
      const r = await call<{ to: string; code: number } | null>('redirect_for', { p_path: path }).catch(() => null);
      return r?.to ? { status: 'redirect', path, title: '', trail: [], blocks: [], redirect: r.to } : NOT_FOUND(path);
    }
  }
}

/** The menu and footer links of the site shell, with the settings the chrome needs (games, chat, address). */
export async function publicShell() {
  const s = await publicSettings();
  return {
    menu: MENU, pages: FIXED_PAGES.map((p) => ({ path: p.path, name: p.name, note: p.note })),
    footer: [
      { title: 'PiggyBank', links: ['/how-it-works', '/virtual-crypto-card', '/physical-card', '/crypto-debit-card', '/non-kyc-crypto-card', '/tiers', '/vault', '/concierge', '/refer', '/fees', '/spend', '/crypto', '/in', '/compare', '/faq', '/answers', '/guides', '/guide'].map((p) => ({ path: p, label: FIXED_PAGES.find((f) => f.path === p)?.name ?? p })) },
      { title: 'More', links: [{ path: '/about', label: 'About' }, { path: '/transparency', label: 'Transparency' }, { path: '/status', label: 'Service status' }, { path: '/reviews', label: 'Reviews' }, { path: '/licensing', label: 'For business' }, { path: '/search', label: 'Search' }, { path: '/contact', label: 'Contact' }, { path: '/support', label: 'Support' }, { path: '/careers', label: 'Careers' }, { path: '/play', label: 'Games' }, { path: '/legal/privacy', label: 'Privacy' }, { path: '/legal/terms', label: 'Terms' }, { path: '/cardholder-terms', label: 'Cardholder terms' }, { path: '/rewards-terms', label: 'Points terms' }, { path: '/freeze-policy', label: 'Account actions' }, { path: '/delete-account', label: 'Delete your account' }, { path: '/legal/cancellation', label: 'Cancellation' }, { path: '/legal/cookies', label: 'Cookies' }] }
    ],
    games_on: !!s.games_on, game_title: s.game_title ?? '', chat_on: !!s.chat_on, chat_greeting: s.chat_greeting || 'Hi. Ask us anything about the card.',
    support_email: s.support_email ?? '', legal_line: `${s.legal_entity || 'PiggyBank'}${s.postal_address ? `, ${s.postal_address}` : ''}.`, disclaimer: 'Crypto prices move. Nothing on this site is investment advice.'
  };
}
