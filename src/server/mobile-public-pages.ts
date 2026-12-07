import 'server-only';
import { call } from '@/lib/db/repo';
import { FAQ, LEGAL, STEPS } from '@/features/site/content';
import { buildPage, linkLabel, type Family, type SeoRow } from '@/features/seo/page';
import { factsSection, linkSection, stepsSection, textSection } from '@/features/seo/viz';
import { FIXED_PAGES } from '@/lib/site';
import { CATEGORIES, USES, catBySlug, usageBySlug } from '@/lib/seo-grid/dims';
import { LETTERS, REASONS, FEATURES, SPEND_SLUG, coinBySlug, cryptoH1, cryptoPath, cryptoText, featureBySlug, indexableCoins, parseCrypto, reasonBySlug, safeBlocks, coinsByLetter } from '@/lib/seo-grid/crypto';
import { compareBases, modPath, NO_MODS, parseCompare, parseMods, type Mods } from '@/lib/seo-grid/grid';
import { childrenOf, countries, nearby, placeBySlug, placeCtx } from '@/lib/seo-grid/places';
import { compareText, gridBlocks, gridFaq, unsafe, variantH1, type Ctx, type Subject } from '@/lib/seo-grid/text';
import { careers, reviewsPublic, seoHub } from './seo';
import { ownFacts, publicSettings } from './public';
import { MENU } from '@/components/menu';
import { learn } from '@/features/learn/server';
import { link, crumbs, texts, htmlBlocks, type Block, type BoardSection, type PageOut } from './mobile-public-blocks';

// The public pages of the app (REQ-094): the same data modules the website pages read, written out as blocks. Each builder
// below names the site page it mirrors. A page that does not exist answers status not_found.
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const HOME: [string, string] = ['Home', '/'];
const page = (path: string, title: string, trail: ReadonlyArray<readonly [string, string?]>, blocks: Block[], noindex = false): PageOut => ({ status: 'ok', path, title, trail: crumbs(trail), blocks, ...(noindex ? { noindex } : {}) });
const head = (kicker: string, h1: string, lead?: string): Block[] => [{ t: 'heading', level: 1, text: h1, kicker }, ...(lead ? texts([lead], true) : [])];
const tg: Block = { t: 'cta', kind: 'telegram', label: 'Open the Telegram bot' };
const tgAs = (label: string): Block => ({ t: 'cta', kind: 'telegram', label });
const geonames = (kind?: string): Block => ({ t: 'text', muted: true, text: `Place data: ${link('GeoNames', 'https://www.geonames.org')} (CC BY 4.0)${kind === 'neighbourhood' ? `, ${link('OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright')} (ODbL)` : ''}.` });
const NOT_FOUND = (path: string): PageOut => ({ status: 'not_found', path, title: 'Page not found', trail: [], blocks: [] });
const factRows = (facts: Array<{ label: string; value: string; source: string; as_of: string }>) => facts.map((f) => ({ label: f.label, value: f.value, note: `${f.source}, ${day(f.as_of)}` }));
const SLUG = /^[A-Za-z0-9-]{2,40}$/;

async function seoLoad(family: Family, a: string, b?: string, c?: string): Promise<SeoRow | { redirect: string } | null> {
  if (![a, b, c].every((x) => x === undefined || SLUG.test(x))) return null;
  const r = await call<SeoRow>('seo_page', { p_family: family, p_a: a, p_b: b ?? null, p_c: c ?? null });
  if (r.status === 'redirect' && r.to) return { redirect: r.to };
  return r.status === 'ok' ? r : null;
}
function gridCtx(m: Mods): Ctx | null {
  const row = m.place ? placeBySlug(m.place) : null;
  if (m.place && !row) return null;
  return { cat: catBySlug(m.cat), use: usageBySlug(m.use), place: row ? placeCtx(row) : null };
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
  const r = await seoLoad(family, a, b, c), ctx = gridCtx(mods);
  const here = `/${family === 'topup' ? 'top-up' : family === 'spend_coin' || family === 'spend_pair' ? 'spend' : family === 'compare' ? 'compare' : 'alternatives'}`;
  if (r && 'redirect' in r) return { status: 'redirect', path: here, title: '', trail: [], blocks: [], redirect: `${r.redirect}${modPath(mods)}` };
  if (!r || !ctx) return NOT_FOUND(here);
  const p = buildPage(family, r), sub = subjectOf(family, r), grid = !!(ctx.cat || ctx.use || ctx.place);
  const path = `${r.path}${modPath(mods)}`;
  const extra = grid ? gridBlocks(sub, r.path, ctx) : [], extraFaq = grid ? gridFaq(sub, ctx) : [];
  const faq = [...extraFaq, ...p.faq];
  const trail = grid ? [...p.trail.slice(0, -1), [p.trail[p.trail.length - 1]![0], r.path] as const, ...[ctx.cat?.name, ctx.use?.name, ctx.place?.name].filter((x): x is string => !!x).map((x) => [x] as const)] : p.trail;
  const near = ctx.place ? nearby(placeBySlug(ctx.place.slug)!, 6) : [];
  const base = !(ctx.cat || ctx.use || ctx.place);
  const links: Array<{ title: string; items: Array<{ href: string; label: string }> }> = family === 'topup' ? [] : [
    ...(base ? [{ title: 'By kind of spending', items: CATEGORIES.map((x) => ({ href: `${r.path}${modPath({ ...mods, cat: x.slug })}`, label: x.name })) }, { title: 'By use', items: USES.map((x) => ({ href: `${r.path}${modPath({ ...mods, use: x.slug })}`, label: x.name })) }] : []),
    ...(near.length ? [{ title: `Near ${ctx.place!.name}`, items: near.map((q) => ({ href: `${r.path}${modPath({ ...mods, place: q.slug })}`, label: q.name })) }] : []),
    ...(ctx.place ? [{ title: `In ${ctx.place.name}`, items: [{ href: `/in/${ctx.place.slug}`, label: `The card in ${ctx.place.name}` }] }] : [])
  ];
  const board: BoardSection[] = [
    ...extra.map((x, i) => section(textSection(`g${i}`, x.heading, x.paragraphs, 'sparkle'))),
    ...(p.facts.length > 0 ? [section(factsSection('The numbers', p.facts))] : []),
    ...(r.networks && r.networks.length > 0 ? [section(linkSection('networks', 'Networks', r.networks.map((n) => ({ href: `/spend/${a}/${n.slug}`, label: `${r.coin!.symbol} on ${n.name}` })), 'globe'))] : []),
    ...(p.steps.length > 0 ? [section(stepsSection(p.steps))] : []),
    ...(p.paragraphs.length > 1 ? [section(textSection('know', 'What to know', p.paragraphs.slice(1), 'shield'))] : [])
  ];
  const related: BoardSection[] = [...links.map((l, i) => section(linkSection(`l${i}`, l.title, l.items))), ...(r.links.length > 0 ? [section(linkSection('related', 'Related', r.links.map((l) => ({ href: l.path, label: linkLabel(l) }))))] : [])];
  const h1 = grid ? variantH1(p.h1, ctx) : p.h1;
  return page(path, h1, trail, [
    ...head(p.kicker, h1, p.paragraphs[0]), tg,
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
  const place = row ? placeCtx(row) : null, use = usageBySlug(m.use);
  const rd = async (family: 'spend_coin' | 'spend_pair', a: string, b?: string) => { const r = await seoLoad(family, a, b); return r && !('redirect' in r) ? r : null; };
  const [x, y] = c.kind === 'coins' ? [await rd('spend_coin', c.a), await rd('spend_coin', c.b)] : [await rd('spend_pair', c.coin!, c.a), await rd('spend_pair', c.coin!, c.b)];
  if (!x || !y) return NOT_FOUND('/compare');
  const side = (r: SeoRow, name: string) => ({ name, facts: r.facts, extra: c.kind === 'coins' ? (r.networks ?? []).map((n) => n.name) : [r.coin!.symbol] });
  const text = compareText(c.kind, side(x, c.kind === 'coins' ? x.coin!.symbol : x.network!.name), side(y, c.kind === 'coins' ? y.coin!.symbol : y.network!.name), { use, place }, c.kind === 'networks' ? x.coin!.symbol : '');
  if (unsafe(text.blocks, text.faq)) return NOT_FOUND('/compare');
  const near = place ? nearby(placeBySlug(place.slug)!, 6) : [];
  const board: BoardSection[] = [
    ...[0, 1].map((n) => ({ id: `side-${n}`, heading: text.head[n]!, icon: 'coin', paras: [] as string[], table: { head: ['Item', text.head[n]!], rows: text.rows.map((r) => [r[0]!, r[n + 1]!]) } })),
    ...text.blocks.filter((q) => q.heading).map((q, i) => section(textSection(`b${i}`, q.heading, q.paragraphs, 'gauge'))),
    ...(use ? [section(textSection('use', use.name, [use.plan.join(' ')], 'users'))] : []),
    ...(place ? [section(textSection('place', `In ${place.name}`, [`PiggyBank is offered worldwide${place.kind === 'country' ? `, ${place.label} included` : ''}. Ask in the Telegram bot, where a person answers, about anything that depends on your situation.`], 'globe'))] : [])
  ];
  const rel = [{ href: x.path, label: `${x.coin!.symbol}${x.network ? ` on ${x.network.name}` : ''}` }, { href: y.path, label: `${y.coin!.symbol}${y.network ? ` on ${y.network.name}` : ''}` },
    ...(!use && !place ? USES.map((u) => ({ href: `${c.base}${modPath({ cat: null, use: u.slug, place: m.place })}`, label: u.name })) : []),
    ...(place ? near.map((q) => ({ href: `${c.base}${modPath({ cat: null, use: m.use, place: q.slug })}`, label: q.name })) : [])];
  return page(`${c.base}${modPath(m)}`, text.h1, [HOME, ['Compare cards', '/compare'], [text.h1]], [
    ...head('Compare', text.h1, text.blocks.find((q) => !q.heading)?.paragraphs[0]), tg,
    { t: 'board', sections: board }, { t: 'faq', items: text.faq },
    { t: 'board', sections: [section(linkSection('related', 'Related', rel))] }, ...(place ? [geonames()] : [])
  ]);
}

/** CryptoView of the site: /crypto/<coin>[/<reason>[/<feature>]][/in/<place>]. */
async function cryptoPage(slug: string, rest: string[]): Promise<PageOut> {
  const coin = coinBySlug(slug), m = parseCrypto(rest);
  if (!coin || !m) return NOT_FOUND('/crypto');
  const row = m.place ? placeBySlug(m.place) : null; if (m.place && !row) return NOT_FOUND('/crypto');
  const reason = reasonBySlug(m.reason), feature = featureBySlug(m.feature), place = row ? placeCtx(row) : null;
  const t = cryptoText(coin, reason, feature, place), blocks = safeBlocks(t.blocks);
  const spend = SPEND_SLUG[coin.slug], hubPaths = new Set((await seoHub().catch(() => [])).filter((h) => h.family === 'spend_coin').map((h) => h.path));
  const spendPath = spend && hubPaths.has(`/spend/${spend}`) ? `/spend/${spend}` : null;
  const path = cryptoPath(coin.slug, m);
  const crumbList: Array<readonly [string, string?]> = [HOME, ['Crypto', '/crypto'], reason || place ? [coin.name, cryptoPath(coin.slug, { reason: null, feature: null, place: null })] : [coin.name]];
  if (reason) crumbList.push(feature || place ? [reason.short, cryptoPath(coin.slug, { reason: reason.slug, feature: null, place: null })] : [reason.short]);
  if (feature) crumbList.push(place ? [feature.short, cryptoPath(coin.slug, { reason: m.reason, feature: m.feature, place: null })] : [feature.short]);
  if (place) crumbList.push([place.name]);
  const around = place ? nearby(row!, 16) : [], near = around.filter((q) => placeBySlug(q.slug)).slice(0, 6), intro = blocks.find((b) => b.id === 'intro');
  const asOf = '2026-12-06';
  const f = [{ subject: coin.slug, label: 'Name', value: coin.name, source: 'Open token lists', as_of: asOf }, { subject: coin.slug, label: 'Symbol', value: coin.symbol, source: 'Open token lists', as_of: asOf }, ...(coin.networks.length ? [{ subject: coin.slug, label: 'Networks', value: coin.networks.join(', '), source: 'Open token lists', as_of: asOf }] : [])];
  const h1 = cryptoH1(coin, { reason, feature }, place);
  return page(path, h1, crumbList, [
    ...head(reason ? 'Crypto card' : 'Coin', h1), ...(intro ? texts(intro.paragraphs, true) : []), tg,
    { t: 'board', sections: [section(factsSection(`${coin.name} in the open token lists`, f)), ...blocks.filter((b) => b.id !== 'intro' && b.id !== 'next').map((b) => section(textSection(b.id, b.heading, b.paragraphs))), ...blocks.filter((b) => b.id === 'next').map((b) => section(textSection(b.id, b.heading, b.paragraphs, 'chat')))] },
    { t: 'faq', title: `Questions about ${coin.name}`, items: t.faq },
    { t: 'board', sections: [
      ...(!reason ? [section(linkSection('reasons', 'Why people want a card', REASONS.map((r) => ({ href: cryptoPath(coin.slug, { reason: r.slug, feature: null, place: m.place }), label: r.title }))))] : []),
      ...(reason && !feature ? [section(linkSection('features', 'What the card service gives', FEATURES.map((x) => ({ href: cryptoPath(coin.slug, { reason: reason.slug, feature: x.slug, place: m.place }), label: x.title }))))] : []),
      section(linkSection('related', 'Sourced pages', [...(spendPath ? [{ href: spendPath, label: `${coin.symbol}: the coin page with fees and limits` }] : []), { href: '/spend', label: 'Coins and networks that top up the card' }, { href: '/fees', label: 'Fees and limits' }, ...(reason ? [{ href: cryptoPath(coin.slug, { reason: null, feature: null, place: null }), label: `The card with ${coin.name}` }] : [])])),
      ...(near.length ? [section(linkSection('near', `Near ${place!.name}`, near.map((q) => ({ href: cryptoPath(coin.slug, { ...m, place: q.slug }), label: q.name })), 'globe'))] : [])] },
    ...(place ? [geonames(place.kind)] : []),
    { t: 'text', muted: true, text: `${coin.name} is named here only to plan a top-up. This page makes no statement about its price and is not investment advice. ${link('Ask a person', '/contact')}.` }
  ]);
}

const MAJOR = ['bitcoin', 'ethereum', 'tether', 'usd-coin', 'solana', 'binancecoin', 'ripple', 'dogecoin', 'tron', 'litecoin', 'the-open-network', 'dai'];
const letterLabel = (l: string) => (l === '0' ? '0 to 9' : l.toUpperCase());
const chips = (items: Array<{ label: string; path: string }>, title?: string): Block => ({ t: 'links', ...(title ? { title } : {}), items });

export async function publicPage(segs: string[], query: URLSearchParams): Promise<PageOut> {
  const path = `/${segs.join('/')}`.toLowerCase().replace(/\/+$/, '') || '/';
  const [a, b, c, d, ...rest] = segs;
  switch (a ?? '') {
    case '': {
      const [facts, s] = await Promise.all([ownFacts(), publicSettings()]);
      return page('/', 'PiggyBank: the crypto card in Telegram', [], [
        { t: 'hero', kicker: 'Crypto card', title: 'Spend your crypto.', em: 'Start in Telegram.', lead: 'PiggyBank is a crypto card you get and manage in a Telegram chat. Top up with crypto, pay where cards are accepted, and reach a person in the same chat.',
          chat: [{ who: 'me', text: 'Get my card' }, { who: 'bot', text: 'Your PiggyBank card is ready.' }, { who: 'me', text: 'Top up with crypto' }, { who: 'bot', text: 'Topped up. Pay where cards are accepted.' }, { who: 'person', text: 'A person is in this chat if you need one.' }] },
        tg, { t: 'cta', kind: 'go', label: 'See how it works', path: '/how-it-works' },
        { t: 'heading', level: 2, text: 'Three steps, all in one chat', kicker: 'How it works' },
        { t: 'cards', items: STEPS.map((x, i) => ({ n: i + 1, title: x.title, body: x.body })) },
        { t: 'heading', level: 2, text: 'Built around the chat you already use', kicker: 'Why PiggyBank' },
        { t: 'cards', items: [
          { title: 'A person replies', body: 'Every message in the bot lands in our team inbox. You are not left with a form and a ticket number.' },
          { title: 'Fees with their sources', body: 'Each fee and limit we publish names where the number comes from and when it was last checked.', path: '/fees', meta: 'Fees and limits' },
          { title: 'Little data on this site', body: 'This website keeps an email if you leave one and a first-party visit count. Card details stay with the card issuer.', path: '/legal/privacy', meta: 'Privacy notice' }] },
        ...(facts.length ? [{ t: 'heading', level: 2, text: 'The numbers, up front', kicker: 'Fees and limits' } as Block, { t: 'facts', rows: facts.slice(0, 6).map((f) => ({ label: f.label, value: f.value })) } as Block, { t: 'cta', kind: 'go', label: 'See the full schedule', path: '/fees' } as Block] : []),
        { t: 'heading', level: 2, text: 'Before you start', kicker: 'Questions' }, { t: 'faq', items: FAQ.slice(0, 5) }, { t: 'cta', kind: 'go', label: 'All questions', path: '/faq' },
        { t: 'heading', level: 2, text: 'Open the bot and say hello', kicker: 'Get started' },
        ...texts(['It takes one tap. The bot shows each step and a person is there when you need one.'], true), tg,
        ...(s.games_on ? [{ t: 'cta', kind: 'go', label: s.game_title || 'Play for a welcome prize', path: '/play' } as Block] : []),
        { t: 'heading', level: 3, text: 'Prefer email?' }, ...texts(['Leave your address and a person will write back.']).map((x) => ({ ...x, muted: true }) as Block), { t: 'form', form: 'lead' }
      ]);
    }
    case 'about': return page(path, 'About PiggyBank, the crypto card', [HOME, ['About']], [
      ...head('About', 'Spend the crypto you already hold', 'PiggyBank is a crypto card you top up with crypto and use wherever cards are accepted, run from one Telegram chat.'),
      { t: 'heading', level: 2, text: 'What the card does' }, ...texts([`You choose a coin and a network in the bot, send to the address it shows, and the balance lands on your card once the network confirms. Then you pay like any card. Your balance and your recent payments are in the bot whenever you want them. See ${link('how it works', '/how-it-works')} and the ${link('coins and networks', '/spend')} it takes.`]),
      { t: 'heading', level: 2, text: 'What it does not do' }, ...texts(['PiggyBank is not an exchange, a wallet for holding savings or an investment product, and nothing here tells you what to buy, sell or hold. The card is provided by our card issuer, which keeps the card details; this website never sees a card number.']),
      { t: 'heading', level: 2, text: 'People, not just a bot' }, ...texts(['Every message in the Telegram bot lands in our team inbox and a person replies. Outside support hours the bot tells you so, and we answer when support opens.']),
      { t: 'heading', level: 2, text: 'Open about costs' }, ...texts([`Every fee is on the ${link('fees and limits page', '/fees')}, each line with its source and the date it was last checked. Network fees are charged by the network, on top.`]),
      { t: 'heading', level: 2, text: 'A quiet website' }, ...texts([`This site runs no advertising trackers and counts visits on its own server. Read the ${link('privacy notice', '/legal/privacy')} and the ${link('common questions', '/faq')}, or ${link('contact us', '/contact')}.`]), tg]);
    case 'how-it-works': return page(path, 'How the PiggyBank card works', [HOME, ['How it works']], [
      ...head('How it works', 'From the bot to your first payment', 'Everything happens in one Telegram chat. Here is each step and what to check on the way.'),
      { t: 'cards', items: STEPS.map((x, i) => ({ n: i + 1, title: x.title, body: x.body })) },
      { t: 'heading', level: 2, text: 'What to check before you send crypto' },
      { t: 'list', items: ['The coin and the network in your wallet match the ones the bot shows. A transfer on another network does not arrive.', 'You copied the address from the bot this time, and its first and last characters match.', `You read the fee your wallet shows. That network fee is charged by the network, on top of anything on our ${link('fees page', '/fees')}.`, 'If the route is new to you, send a small amount first.'] },
      ...texts([`See the ${link('coins and networks', '/spend')} the card accepts, or read the ${link('common questions', '/faq')}.`]), tg]);
    case 'faq': return page(path, 'PiggyBank card questions and answers', [HOME, ['Questions']], [
      ...head('Questions', 'Questions, with plain answers'), { t: 'faq', items: FAQ.slice() },
      { t: 'heading', level: 2, text: 'Something else?' }, ...texts(['Ask in the bot. A person replies.']), tg]);
    case 'fees': {
      const facts = await ownFacts();
      return page(path, 'PiggyBank card fees and limits', [HOME, ['Fees and limits']], [
        ...head('Fees and limits', 'What the card costs', 'Each line below names where the number comes from and when it was last checked.'),
        ...(facts.length ? [{ t: 'facts', rows: factRows(facts) } as Block] : [{ t: 'heading', level: 2, text: 'The schedule is being confirmed' } as Block, ...texts(["We publish a fee or a limit here only once the card issuer has confirmed it, with its source and date. Until then, ask in the Telegram bot and a person will give you today's numbers."])]),
        { t: 'heading', level: 2, text: 'Two costs that are never ours' },
        ...texts(['The network fee for a crypto transfer is charged by the network and shown by your wallet before you confirm. A merchant or cash machine may add its own charge. Neither appears in the table above.', `Top-up details differ by coin and network. See ${link('coins and networks', '/spend')}.`]), tgAs('Ask about fees in the bot')]);
    }
    case 'legal': {
      const dd = LEGAL[b ?? '']; if (!dd) return NOT_FOUND(path);
      return page(path, dd.title, [HOME, [dd.title]], [...head('Legal', dd.title), { t: 'text', muted: true, text: 'Version of November 2026. This text is a working draft until the company\'s lawyer has reviewed it.' }, ...dd.sections.flatMap(([h, ps]) => [{ t: 'heading', level: 2, text: h } as Block, ...texts(ps)])]);
    }
    case 'contact': {
      const s = await publicSettings();
      return page(path, 'Contact the PiggyBank team', [HOME, ['Contact']], [
        ...head('Contact', 'Talk to us'),
        ...(query.get('bot') === 'soon' ? [{ t: 'note', kind: 'warn', text: 'The Telegram bot link is being set up. Leave your email here and we will write to you.' } as Block] : []),
        ...texts(['The Telegram bot is the fastest way. Your message lands in our team inbox and a person replies in the same chat.'], true), tg,
        ...(s.support_email ? [{ t: 'text', text: `Email: ${link(s.support_email, `mailto:${s.support_email}`)}` } as Block] : []),
        { t: 'heading', level: 2, text: 'Or write by email' }, { t: 'form', form: 'contact' }]);
    }
    case 'careers': {
      const jobs = await careers();
      if (!b) return page(path, 'Careers at PiggyBank', [HOME, ['Careers']], [...head('Careers', 'Work with PiggyBank', 'We are a small remote team. Our customers reach us in Telegram, and we answer like people.'),
        ...(jobs.length ? [{ t: 'cards', items: jobs.map((j) => ({ title: j.title, meta: [j.team, j.location, j.kind].filter(Boolean).join(' · '), body: j.summary, path: `/careers/${j.slug}` })) } as Block] : [{ t: 'heading', level: 2, text: 'No open roles today' } as Block, ...texts(['New roles are posted on this page first.'])])]);
      const j = jobs.find((x) => x.slug === b); if (!j) return NOT_FOUND(path);
      return page(path, j.title, [HOME, ['Careers', '/careers'], [j.title]], [...head([j.team, j.location, j.kind].filter(Boolean).join(' · '), j.title, j.summary), ...texts(j.body.split(/\n{2,}/).filter(Boolean)), { t: 'heading', level: 2, text: 'Apply' }, { t: 'form', form: 'apply', slug: j.slug }]);
    }
    case 'status': {
      interface C { key: string; name: string; status: string; note: string | null; uptime_90d: number | null; days: Array<{ d: string; ok: number }> }
      interface I { id: string; component: string; title: string; impact: string; status: string; started_at: string; resolved_at: string | null; updates: Array<{ status: string; body: string; at: string }> }
      const WORD: Record<string, string> = { operational: 'Working', degraded: 'Slower than normal', partial_outage: 'Partly down', major_outage: 'Down' };
      const t = (iso: string) => new Date(iso).toLocaleString('en-CA', { timeZone: 'America/Toronto', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
      const s = await call<{ at: string; overall: number; components: C[]; incidents: I[] }>('status_public').catch(() => null);
      return page(path, 'PiggyBank service status', [HOME, ['Service status']], [
        ...head('Service status', 'Is PiggyBank working?'),
        ...(!s ? <Block[]>[{ t: 'heading', level: 2, text: 'Status is loading slowly' }, ...texts(['We could not read the live status just now. If something is not working, message the bot and a person will tell you.'])] : <Block[]>[
          ...texts([s.overall === 0 ? 'Everything is working.' : s.overall === 1 ? 'Something is slower than normal. Details below.' : 'Something is down. Details and updates below.'], true),
          { t: 'text', muted: true, text: `Checked every minute. Last check ${t(s.at)} (Toronto time).` },
          ...s.components.map((x) => ({ t: 'status', name: x.name, state: x.status, word: WORD[x.status] ?? x.status, uptime: x.uptime_90d, days: x.days.slice(-90).map((q) => q.ok) }) as Block),
          { t: 'heading', level: 2, text: 'Incidents in the last 90 days' },
          ...(s.incidents.length ? s.incidents.map((i) => ({ t: 'cards', items: [{ title: i.title, meta: `${i.component} · ${i.status === 'resolved' ? `resolved ${t(i.resolved_at ?? i.started_at)}` : i.status} · started ${t(i.started_at)}`, body: i.updates.map((u) => `${t(u.at)}: ${u.body}`).join('\n') }] }) as Block) : [{ t: 'text', muted: true, text: 'No incidents in the last 90 days.' } as Block])]),
        ...texts([`See also ${link('transparency numbers', '/transparency')}. The official status updates are also posted in our Telegram channel.`]), tgAs('Ask the bot')]);
    }
    case 'transparency': {
      interface T { fee_bps: number; fx: string; tiers: Array<{ name: string; design: string; price_cents: number | null; one_time: boolean; rate: number }>; physical_usd: number; point_cents: number; custody: string; wallets: string; security_contact: string; last_pentest: string; wind_down_days: number; wind_down_months: number; month: string;
        actions: { cases: number; by_reason: Record<string, number>; median_hours: number | null; returned_pct: number | null }; disputes: { opened: number; won: number; lost: number }; sla: Array<{ tier: string; target_hours: number; on_time_pct: number | null }>;
        attestation: { at: string; balances_cents: number; points_cents: number; pending_topups: number; program_cents: number | null } | null; terms: Array<{ at: string; what: string }> }
      const usd = (n: number | null | undefined) => `$${(Number(n ?? 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      const d = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Toronto', month: 'long', day: 'numeric', year: 'numeric' });
      const x = await call<T>('transparency_public').catch(() => null);
      const body: Block[] = !x ? [{ t: 'heading', level: 2, text: 'The numbers are loading slowly' }, ...texts(['Try again in a minute, or ask in the bot.'])] : [
        { t: 'heading', level: 2, text: 'Fees: the whole list' },
        { t: 'facts', rows: [{ label: 'Top-up', value: `${x.fee_bps / 100}% of each top-up, shown before you send`, note: 'Your wallet pays its own network fee' }, { label: 'Spending, declines, disputes, refunds', value: '$0' }, { label: 'Foreign purchases', value: x.fx },
          ...x.tiers.map((q) => ({ label: `${q.name} tier`, value: q.price_cents ? `${usd(q.price_cents)}${q.one_time ? ' once, with 12 months' : ' a year'}, or by spend` : 'Free', note: q.design })),
          { label: 'Physical replacement card', value: usd(x.physical_usd * 100) }, { label: 'Points', value: `1 point = ${x.point_cents} cents as card balance`, note: 'Never paid out as crypto or cash' }] },
        { t: 'heading', level: 2, text: 'Where the money is' }, ...texts([x.custody]),
        ...(x.wallets ? [...texts(['Our deposit wallets, for anyone to check on chain:']), { t: 'mono', text: x.wallets } as Block] : [{ t: 'text', muted: true, text: 'Our deposit wallet addresses are published here once the funding processor is live.' } as Block]),
        ...(x.attestation ? texts([`On ${d(x.attestation.at)}: cardholder balances ${usd(x.attestation.balances_cents)}, points owed ${usd(x.attestation.points_cents)}, ${x.attestation.pending_topups} top-ups in progress${x.attestation.program_cents !== null ? `, program account ${usd(x.attestation.program_cents)}` : ''}. An outside attestation is planned.`]) : []),
        { t: 'heading', level: 2, text: `When we act on an account (${x.month})` },
        ...texts([`Accounts restricted: ${x.actions.cases}${Object.keys(x.actions.by_reason).length ? ` (${Object.entries(x.actions.by_reason).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(', ')})` : ''}. Median time to a decision: ${x.actions.median_hours ?? 'none yet'}${x.actions.median_hours !== null ? ' hours' : ''}. Restored or balance returned: ${x.actions.returned_pct ?? 'none yet'}${x.actions.returned_pct !== null ? '%' : ''}.`,
          'Our promise: a case card at once with the reason, a first human reply within 24 hours, a decision within 5 business days, and the remaining balance returned unless a legal order stops it. Extra checks happen only after a flagged deposit, chargeback abuse, an issuer request or a legal order.',
          `Disputes: ${x.disputes.opened} opened, ${x.disputes.won} won, ${x.disputes.lost} lost. Disputes are always free.`]),
        { t: 'heading', level: 2, text: 'Support times we hit' }, { t: 'list', items: x.sla.map((q) => `${q.tier}: first reply promised within ${q.target_hours} hours, on time ${q.on_time_pct ?? 'n/a'}${q.on_time_pct !== null ? '%' : ''}`) },
        { t: 'heading', level: 2, text: 'If we ever close' }, ...texts([`${x.wind_down_days} days' notice, and balances stay withdrawable for ${x.wind_down_months} months.`]),
        { t: 'heading', level: 2, text: 'Security' }, ...texts([`PiggyBank never stores a card number or security code: the card issuer holds them and shows them only in its own secure view. Online payment checks (3DS) are on by default. Report a security problem to ${x.security_contact}${x.last_pentest ? `. Last outside security test: ${x.last_pentest}` : ''}.`]),
        { t: 'heading', level: 2, text: 'Rewards terms changes' }, ...(x.terms.length ? [{ t: 'list', items: x.terms.map((q) => `${d(q.at)}: ${q.what}`) } as Block] : [{ t: 'text', muted: true, text: "No changes since launch. A change only affects future earning, with 30 days' notice." } as Block])];
      return page(path, 'PiggyBank transparency', [HOME, ['Transparency']], [...head('Transparency', 'The numbers behind the card'), ...body, ...texts([`See the live ${link('service status', '/status')} and the ${link('fee schedule', '/fees')}.`]), tgAs('Ask the bot')]);
    }
    case 'reviews': {
      const r = await reviewsPublic(5_000);
      const when = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
      return page(path, 'PiggyBank reviews from cardholders', [HOME, ['Reviews']], [
        ...head('Reviews', 'What cardholders wrote', 'Only a cardholder with a paid order can leave a review, one per order. We show them as written. A person on our team reads each one before it appears.'),
        ...(r.count === 0 ? [{ t: 'heading', level: 2, text: 'No reviews yet' } as Block, ...texts(['When cardholders review their orders, the reviews appear here. We never write our own.'])]
          : [{ t: 'text', text: `${r.average} out of 5, from ${r.count} ${r.count === 1 ? 'review' : 'reviews'}.` } as Block, ...r.items.map((x) => ({ t: 'review', rating: x.rating, body: x.body, meta: `${x.offer} at ${x.business} · ${when(x.at)}`, reply: x.reply }) as Block)]),
        { t: 'heading', level: 2, text: 'Questions about the card?' }, tg]);
    }
    case 'search': return page(path, 'Search PiggyBank', [HOME, ['Search']], [...head('Search', 'Search this site'), { t: 'search' }, { t: 'heading', level: 2, text: 'Rather ask a person?' }, tg], true);
    case 'play': {
      const g = await call<{ on: boolean; title: string; prizes: string[] }>('game_state').catch(() => ({ on: false, title: '', prizes: [] as string[] }));
      return page(path, 'PiggyBank welcome prize game', [HOME, ['Prize game']], g.on ? [
        ...head('Prize game', g.title), ...texts(['One spin per person. Every spin wins one of the prizes below, and the code arrives by email.'], true),
        { t: 'game', title: g.title, prizes: g.prizes }, { t: 'text', muted: true, text: 'The draw is made on our server and each prize has a fixed chance. We use your email to send the code and to reply if you write to us.' }]
        : [...head('Prize game', 'The prize game is closed right now', 'Check back soon, or open the bot to get started today.'), tg], !g.on);
    }
    case 'guide': {
      const g = await learn.publicGuide('cardholder').catch(() => null);
      if (!g) return NOT_FOUND(path);
      return page(path, 'Cardholder guide to the PiggyBank card', [HOME, ['Cardholder guide']], [...head('Guide', g.title, g.blurb),
        ...g.sections.flatMap((s) => [{ t: 'heading', level: 2, text: s.title } as Block, ...(s.blurb ? [{ t: 'text', muted: true, text: s.blurb } as Block] : []), ...htmlBlocks(s.html)]), tg]);
    }
    case 'unsubscribe': return page(path, 'Unsubscribe', [HOME, ['Unsubscribe']], [...head('Email', 'Unsubscribe')], true);
    case 'crypto': {
      if (!b) return page(path, 'Spend Crypto With a Card, by Coin', [HOME, ['Crypto']], [
        ...head('Crypto', 'Spend crypto with a card, by coin', `Pick the coin you hold. Each page shows how to plan a top-up for one of ${REASONS.length} reasons, from travel to monthly budgets. We cover ${indexableCoins().length.toLocaleString('en-CA')} coins and tokens from the open token lists. Which coins actually top up the card is on the ${link('coins and networks', '/spend')} page.`),
        { t: 'heading', level: 2, text: 'Popular coins' }, chips(MAJOR.map((s) => coinBySlug(s)).filter((x) => !!x).map((x) => ({ label: x!.name, path: `/crypto/${x!.slug}` }))),
        { t: 'heading', level: 2, text: 'Every coin, by first letter' }, chips(LETTERS.map((l) => ({ label: letterLabel(l), path: `/crypto-list/${l}` }))), tg]);
      return cryptoPage(b, [c, d, ...rest].filter((x): x is string => !!x));
    }
    case 'crypto-list': {
      const l = b ?? ''; if (!LETTERS.includes(l)) return NOT_FOUND(path);
      return page(path, `Crypto Coins Starting With ${letterLabel(l)}`, [HOME, ['Crypto', '/crypto'], [letterLabel(l)]], [...head('Crypto', `Coins starting with ${letterLabel(l)}`), chips(coinsByLetter(l).map((x) => ({ label: x.name, path: `/crypto/${x.slug}` })))]);
    }
    case 'spend': {
      const all = await seoHub();
      if (!b) {
        const list = all.filter((h) => h.family !== 'compare' && h.family !== 'alternatives');
        const coins = all.filter((h) => h.family === 'spend_coin').map((h) => h.a), pairs = all.filter((h) => h.family === 'spend_pair').map((h) => ({ coin: h.a, network: h.b! }));
        const compares = compareBases(coins, pairs).slice(0, 120);
        return page(path, 'Coins and networks for the card', [HOME, ['Coins and networks']], [...head('Coins and networks', 'Coins and networks'),
          ...(list.length ? [...texts(['Each page below covers one coin or one exact coin and network route, with the numbers that apply to it.'], true), chips(list.map((h) => ({ label: h.label, path: h.path })))] : [{ t: 'heading', level: 2, text: 'Being confirmed' } as Block, ...texts(['We list a coin or network here only once the card issuer has confirmed it. Until then, ask in the bot which coins the card takes today.'])]),
          ...texts([`Read ${link('how the card works', '/how-it-works')} or the ${link('fees and limits', '/fees')}.`]),
          ...(compares.length ? [{ t: 'heading', level: 2, text: 'Compare' } as Block, chips(compares.map((p) => { const [, , k, x, y] = p.split('/'); return { label: k === 'coins' ? x!.replace('-vs-', ' or ').toUpperCase() : `${x!.toUpperCase()}: ${y!.replace('-vs-', ' or ').toUpperCase()}`, path: p }; }))] : []), tg]);
      }
      if (!c) return seoPage('spend_coin', b);
      const coinPage = ['at', 'for', 'in'].includes(c);
      if (coinPage) { const m = parseMods([c, d, ...rest].filter((x): x is string => !!x)); return m ? seoPage('spend_coin', b, undefined, undefined, m) : NOT_FOUND(path); }
      const m = parseMods([d, ...rest].filter((x): x is string => !!x)); return m ? seoPage('spend_pair', b, c, undefined, m) : NOT_FOUND(path);
    }
    case 'top-up': return segs.length === 5 && d === 'from' && b && c ? seoPage('topup', b, c, rest[0]) : NOT_FOUND(path);
    case 'compare': {
      if (!b) {
        const list = (await seoHub()).filter((h) => h.family === 'compare' || h.family === 'alternatives');
        return page(path, 'Compare the PiggyBank card', [HOME, ['Compare cards']], [...head('Compare cards', 'Compare cards'),
          ...(list.length ? [...texts(["Each page gives the PiggyBank side of the comparison: our own numbers, with sources. We make no claims about other cards."], true), chips(list.map((h) => ({ label: h.label, path: h.path })))] : [{ t: 'heading', level: 2, text: 'Being confirmed' } as Block, ...texts(['Comparison pages are published once our own fee schedule is confirmed. Until then, see how the card works or ask in the bot.'])]),
          ...texts([`Read ${link('how the card works', '/how-it-works')} or the ${link('fees and limits', '/fees')}.`]), tg]);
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
        const cs = countries();
        return page(path, 'The card by country', [HOME, ['Countries']], [...head('Countries', 'The card by country', 'PiggyBank is offered worldwide. Pick a country to see the coins and networks you can spend by card. Ask in the Telegram bot for anything that depends on your situation; a person answers there.'),
          { t: 'board', sections: [{ id: 'countries', heading: 'Countries', icon: 'globe', paras: [], stats: [{ value: String(cs.length), label: 'Countries with a page', key: true }], links: cs.map((x) => ({ href: `/in/${x.slug}`, label: x.name })) }] },
          { t: 'text', muted: true, text: `Place data: ${link('GeoNames', 'https://www.geonames.org')} (CC BY 4.0).` }]);
      }
      const row = placeBySlug(b); if (!row) return NOT_FOUND(path);
      const p = placeCtx(row), kids = childrenOf(row, 30), near = nearby(row, 8);
      const bases = (await seoHub().catch(() => [])).filter((h) => h.family === 'spend_coin' || h.family === 'spend_pair');
      const sections: BoardSection[] = [
        { id: 'glance', heading: `${p.name} in numbers`, icon: 'pin', paras: [], stats: [...(bases.length ? [{ value: String(bases.length), label: 'Coin and network pages here' }] : []), ...(kids.length ? [{ value: String(kids.length), label: `Places in ${p.name} listed` }] : []), ...(near.length ? [{ value: String(near.length), label: 'Places nearby listed' }] : [])] },
        ...(bases.length ? [{ id: 'coins', heading: 'Coins and networks', icon: 'coin', paras: [], links: bases.slice(0, 60).map((h) => ({ href: `${h.path}/in/${row.slug}`, label: `${h.label} in ${p.name}` })) }] : []),
        ...(kids.length ? [{ id: 'inside', heading: `Places in ${p.name}`, icon: 'pin', paras: [], links: kids.map((q) => ({ href: `/in/${q.slug}`, label: q.name })) }] : []),
        ...(near.length ? [{ id: 'near', heading: `Near ${p.name}`, icon: 'route', paras: [], links: near.map((q) => ({ href: `/in/${q.slug}`, label: q.name })) }] : [])];
      return page(path, `The PiggyBank card in ${p.label}`, [HOME, ['Countries', '/in'], [p.name]], [
        ...head('Countries', `The PiggyBank card in ${p.label}`, `PiggyBank is offered worldwide${p.kind === 'country' ? `, and that includes ${p.label}` : `. This page has no facts that are specific to ${p.label}`}. Nothing here is a statement about the rules, taxes or reporting duties where you live.`), tg,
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
  const pages = FIXED_PAGES.filter((p) => p.path !== '/play' || s.games_on);
  return {
    menu: MENU, pages: pages.map((p) => ({ path: p.path, name: p.name, note: p.note })),
    footer: [
      { title: 'PiggyBank', links: ['/how-it-works', '/fees', '/spend', '/compare', '/in', '/faq', '/guide', '/about', '/reviews', '/search'].map((p) => ({ path: p, label: FIXED_PAGES.find((f) => f.path === p)?.name ?? p })) },
      { title: 'More', links: [{ path: '/contact', label: 'Contact' }, { path: '/careers', label: 'Careers' }, ...(s.games_on ? [{ path: '/play', label: 'Prize game' }] : []), { path: '/legal/privacy', label: 'Privacy' }, { path: '/legal/terms', label: 'Terms' }, { path: '/legal/cancellation', label: 'Cancellation' }, { path: '/legal/cookies', label: 'Cookies' }] }
    ],
    games_on: !!s.games_on, game_title: s.game_title ?? '', chat_on: !!s.chat_on, chat_greeting: s.chat_greeting || 'Hi. Ask us anything about the card.',
    support_email: s.support_email ?? '', legal_line: `${s.legal_entity || 'PiggyBank'}${s.postal_address ? `, ${s.postal_address}` : ''}.`, disclaimer: 'Crypto prices move. Nothing on this site is investment advice.'
  };
}
