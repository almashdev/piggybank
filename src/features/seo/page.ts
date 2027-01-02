import { longDate } from '../../lib/dates.ts';
import { routeName } from '../card/format.ts';
// The programmatic page builder. Pure: one database row in, the whole page out. Every number on the page is a fact row
// (value, source, date); a missing fact drops its sentence, never a filler line. No sentence here states legality,
// identity-check rules or a guarantee: those may only come from issuer-approved facts, and the fact writer refuses them.
export interface Fact { subject: string; label: string; value: string; source: string; as_of: string }
export interface SeoRow {
  status: 'ok' | 'redirect' | 'gone' | 'paused'; to?: string; path: string; indexable: boolean; fact_count: number;
  coin?: { slug: string; symbol: string; name: string } | null; network?: { slug: string; name: string; chain: string } | null;
  wallet?: { slug: string; name: string; kind: string } | null; card?: { slug: string; name: string } | null;
  networks?: Array<{ slug: string; name: string; chain: string }> | null; also?: string[];
  facts: Fact[]; links: Array<{ path: string; family: string; a: string; b: string | null; c: string | null }>; lastmod: string | null;
}
export type Family = 'spend_coin' | 'spend_pair' | 'topup' | 'compare' | 'alternatives';
/** The note in place of a top-up page whose network is closed for the moment (app.seo_page, status paused). The website and the app say the same. */
export function pausedNote(r: SeoRow) {
  const sym = r.coin!.symbol, what = r.network ? `${sym} on ${r.network.name}` : sym, open = r.networks ?? [];
  return { title: fit(`${what} top-ups are paused`, 'Top-ups are paused'), description: `Topping up with ${what} is paused right now. See what is open, or ask a person.`, h1: `${what} is paused right now`,
    lead: `You cannot top up with ${what} at the moment. Please send nothing ${r.network ? 'on this network' : 'in this coin'} until it opens again.`,
    more: 'Cards and balances work as usual. A top-up that we already received is not affected.',
    links: [...open.map((n) => ({ path: `/spend/${r.coin!.slug}/${n.slug}`, label: `${sym} on ${n.name} is open` })), { path: '/spend', label: 'See every open coin and network' }] };
}
export interface Built {
  title: string; description: string; h1: string; kicker: string; paragraphs: string[]; steps: string[];
  facts: Fact[]; faq: Array<{ question: string; answer: string }>; faqHasData: boolean; note: string | null; words: number;
  trail: Array<readonly [string, string?]>;
}

const day = (iso: string) => longDate(iso.slice(0, 10)) || iso;
const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const fit = (base: string, alt: string) => (base.length <= 48 ? base : alt.length <= 48 ? alt : alt.slice(0, 48));
export const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
export const linkLabel = (l: { family: string; a: string; b: string | null; c: string | null }) =>
  l.family === 'spend_coin' ? `Spend ${l.a.toUpperCase()}` : l.family === 'spend_pair' ? `${routeName(l.a, l.b!)}`
    : l.family === 'topup' ? `Top up ${routeName(l.a, l.b!)} from ${l.c}` : l.family === 'compare' ? `${l.a} compared` : `Alternatives to ${l.a}`;

export function buildPage(family: Family, r: SeoRow): Built {
  const facts = r.facts;
  const own = (prefix: string) => facts.filter((f) => f.subject.startsWith(prefix));
  const sentence = (f: Fact, about: string) => `${f.label} for ${about}: ${f.value} (${f.source}, ${day(f.as_of)}).`;
  const faqOf = (fs: Fact[], about: string) => fs.slice(0, 8).map((f) => ({ question: `What is the ${lc(f.label)} for ${about}?`, answer: `${f.value}. Source: ${f.source}, as of ${day(f.as_of)}.` }));
  let b: Omit<Built, 'words' | 'faqHasData'>;

  if (family === 'spend_coin') {
    const c = r.coin!, nets = r.networks ?? [], list = nets.map((n) => n.name).join(', ');
    const fs = own('coin:');
    b = {
      kicker: 'Coins', h1: `Spend ${c.symbol} with the PiggyBank card`,
      title: fit(`Spend ${c.symbol} with a crypto card`, `Spend ${c.symbol} by card`), 
      description: `Top up the PiggyBank card with ${c.name} (${c.symbol}) on ${nets.length} ${nets.length === 1 ? 'network' : 'networks'}: ${list}. Fees and limits with their sources.`.slice(0, 160),
      paragraphs: [
        `The PiggyBank card takes ${c.name} (${c.symbol}) as a top-up. You send ${c.symbol} to the top-up address the Telegram bot gives you, the balance arrives on the card, and you pay with the card where cards are accepted.`,
        nets.length ? `${c.symbol} can arrive on ${nets.length === 1 ? 'one network' : `${nets.length} networks`}: ${list}. The network you choose decides the transfer fee your wallet charges and how long the transfer takes, so open the page for the network you plan to use before you send.` : '',
        `Always send ${c.symbol} on the same network the bot shows for your address. A transfer sent on a different network does not arrive, and a network cannot reverse it. If you are not sure which network your wallet uses for ${c.symbol}, ask in the bot before you send; our team answers there.`,
        ...fs.map((f) => sentence(f, c.symbol))
      ],
      steps: [`Open the Telegram bot and choose top up.`, `Pick ${c.symbol} and the network your wallet supports.`, `Send ${c.symbol} to the address shown, on that same network.`, `Wait for the network to confirm. The bot tells you when the balance is on the card.`],
      facts: fs, faq: [...faqOf(fs, c.symbol), { question: `Which networks can I use to top up with ${c.symbol}?`, answer: nets.length ? `${list}.` : 'Ask in the bot.' }],
      note: null, trail: [['Home', '/'], ['Coins and networks', '/spend'], [c.symbol]]
    };
  } else if (family === 'spend_pair' || family === 'topup') {
    const c = r.coin!, n = r.network!, about = `${c.symbol} on ${n.name}`;
    const pair = own('pair:'), coinFacts = own('coin:'), w = r.wallet, wf = [...own('wallet:'), ...own('topup:')];
    const base = [
      `This page covers one exact route: ${c.name} (${c.symbol}) sent over ${n.name}, the token standard of the ${n.chain} network, to the PiggyBank card. Each number below comes from a named source with its date, so you can check it before you move money.`,
      ...pair.map((f) => sentence(f, about)),
      `${n.name} transfers are paid for in the ${n.chain} network's own fee, charged by your wallet or exchange on top of anything listed here. That fee changes with how busy ${n.chain} is, so look at what your wallet shows on the confirm screen before you approve the transfer.`,
      `Send only ${c.symbol}, and only on ${n.name}, to a ${n.name} top-up address. ${c.symbol} sent to that address over another network does not reach the card. Copy the address from the bot each time instead of reusing an old one, and send a small amount first if the route is new to you.`,
      ...coinFacts.map((f) => sentence(f, c.symbol))
    ];
    if (family === 'spend_pair') {
      b = {
        kicker: n.chain, h1: `Spend ${c.symbol} on ${n.name} with the PiggyBank card`,
        title: fit(`Spend ${c.symbol} on ${n.name} with a card`, `${c.symbol} on ${n.name} by card`),
        description: `Top up the PiggyBank card with ${c.symbol} over ${n.name} (${n.chain}): ${pair.slice(0, 3).map((f) => `${lc(f.label)} ${f.value}`).join(', ') || 'steps and what to check before you send'}.`.slice(0, 160),
        paragraphs: base,
        steps: [`Open the Telegram bot and choose top up.`, `Choose ${c.symbol}, then ${n.name}.`, `In your wallet, pick ${c.symbol} and set the network to ${n.name} (${n.chain}).`, `Paste the address from the bot, check the first and last characters, and send.`, `The bot confirms when ${n.chain} has confirmed the transfer.`],
        facts: pair, faq: [...faqOf(pair, about), { question: `What happens if I send ${c.symbol} on the wrong network?`, answer: `It does not arrive on the card. Only ${n.name} transfers reach a ${n.name} address, so match the network in your wallet to the one in the bot.` }],
        note: null, trail: [['Home', '/'], ['Coins and networks', '/spend'], [c.symbol, `/spend/${c.slug}`], [n.name]]
      };
    } else {
      b = {
        kicker: 'Top-up guide', h1: `Top up with ${c.symbol} on ${n.name} from ${w!.name}`,
        title: fit(`Top up ${c.symbol} (${n.name}) from ${w!.name}`, `${c.symbol} ${n.name} top-up from ${w!.name}`),
        description: `Send ${c.symbol} over ${n.name} from ${w!.name} to the PiggyBank card, step by step, with the fees and limits that apply and where each number comes from.`.slice(0, 160),
        paragraphs: [`How to move ${c.symbol} from ${w!.name} to the PiggyBank card over ${n.name}.`, ...wf.map((f) => sentence(f, `${w!.name}`)), ...base],
        steps: [`Open the Telegram bot, choose top up, then ${c.symbol} and ${n.name}. Copy the address.`, `Open ${w!.name} and choose to send or withdraw ${c.symbol}.`, `Set the network to ${n.name} (${n.chain}). ${w!.name} may list it under the chain's name.`, `Paste the address, enter the amount, read the fee ${w!.name} shows, and confirm.`, `Wait for ${n.chain} to confirm. The bot tells you when the balance is on the card.`],
        facts: [...wf, ...pair], faq: [...faqOf(wf, `${w!.name}`), ...faqOf(pair, about)].slice(0, 8),
        note: `${w!.name} is named only so you can find this guide. PiggyBank is not affiliated with ${w!.name}, and ${w!.name} does not endorse it.`,
        trail: [['Home', '/'], ['Coins and networks', '/spend'], [c.symbol, `/spend/${c.slug}`], [n.name, `/spend/${c.slug}/${n.slug}`], [`From ${w!.name}`]]
      };
    }
  } else {
    const k = r.card!, fs = own('own'), alt = family === 'alternatives';
    b = {
      kicker: alt ? 'Alternatives' : 'Compare', h1: alt ? `An alternative to ${k.name}: the PiggyBank card` : `${k.name} and the PiggyBank card`,
      title: alt ? fit(`${k.name} alternative: PiggyBank card`, `Alternative to ${k.name}`) : fit(`${k.name} vs PiggyBank card`, `${k.name} vs PiggyBank`),
      description: `Looking at ${k.name}? Here are the PiggyBank card's own fees and limits, each with its source and date, so you can set them beside ${k.name}'s published terms.`.slice(0, 160),
      paragraphs: [
        `People who search for ${k.name} are usually choosing a card to spend crypto with. This page gives the PiggyBank side of that choice: our own fees and limits, each with the source and the date it was last checked.`,
        `We do not describe ${k.name}'s fees, limits or rules here. Card terms change, and the only reliable place for ${k.name}'s numbers is ${k.name}'s own published terms. Read those, then set them beside the table below.`,
        ...fs.map((f) => sentence(f, 'the PiggyBank card')),
        `When you compare two cards, line up the same things on both: what a top-up costs, what a payment in another currency costs, the limits per day and per month, which coins and networks each takes, and how you reach a person when something goes wrong. With PiggyBank that last one is the Telegram bot: ask for a person there and one takes over.`
      ],
      steps: [], facts: fs, faq: faqOf(fs, 'the PiggyBank card'),
      note: `${k.name} is a trademark of its owner. PiggyBank is not affiliated with ${k.name}. This page makes no claim about ${k.name}.`,
      trail: [['Home', '/'], ['Compare cards', '/compare'], [k.name]]
    };
  }
  const paragraphs = b.paragraphs.filter(Boolean);
  const words = wordCount([b.h1, ...paragraphs, ...b.steps, ...b.faq.flatMap((q) => [q.question, q.answer]), b.note ?? ''].join(' '));
  return { ...b, paragraphs, words, faqHasData: b.faq.filter((q) => /Source: /.test(q.answer)).length >= 3 };
}

/** Wording a generated page may never carry. The copy check and the unit test both use it. */
export const FORBIDDEN = /\b(legal in|no id (required|needed)|no kyc|guarantee[ds]?|anonymous|untraceable|tax[- ]free|risk[- ]free)\b/i;
