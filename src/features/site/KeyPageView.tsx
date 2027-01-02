import Link from 'next/link';
import '@/styles/key-pages.css';
import { Faq, Shell } from '@/components/site';
import { SITE } from '@/lib/site';
import { siteData } from '@/server/site-data';
import { meta } from './content';
import { BookCall } from '@/features/calls/BookCall';
import { BOOK } from '@/features/calls/words';
import { callSlots } from '@/server/calls';
import { LeadForm } from './forms';
import { KEY_PAGES, type KeyPage, type KeyPath, type KeySection } from './key-pages';
import { Band, StillCard, Steps, Top } from './Parts';
import { cardNode } from './schema';

/** Columns with a name of their own read as a plain table; a first column without a head becomes a line above its values, so three
 *  columns fit a phone. */
function KeyTable({ t, name }: { t: NonNullable<KeySection['table']>; name: string }) {
  if (t.head[0]) return <div className="scroll"><table className="lim"><caption className="sr">{name}</caption><thead><tr>{t.head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{t.rows.map((r) => <tr key={r[0]}>{r.map((v, i) => (i ? <td key={i}>{v}</td> : <th key={i} scope="row">{v}</th>))}</tr>)}</tbody></table></div>;
  const cols = t.head.slice(1);
  return <table className="tt"><caption className="sr">{name}</caption><thead><tr>{cols.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
    {t.rows.map((r) => <tbody key={r[0]}><tr><th colSpan={cols.length} scope="rowgroup">{r[0]}</th></tr><tr>{r.slice(1).map((v, i) => <td key={i}>{v}</td>)}</tr></tbody>)}</table>;
}
export function keyMeta(path: KeyPath) { const k: KeyPage = KEY_PAGES[path]; return meta({ title: k.title, path, description: k.description }); }
/** A page for one kind of card (key-pages.ts). `ask` adds the booking of a call, when the team takes calls, and the message form at the end. */
export async function KeyPageView({ path, ask }: { path: KeyPath; ask?: boolean }) {
  const [d, calls] = await Promise.all([siteData(), ask ? callSlots() : null]), k: KeyPage = KEY_PAGES[path], x = d ? k.doc(d) : null, tier = x?.card === undefined ? undefined : d?.tiers[x.card];
  const service = path === '/licensing' ? { '@type': 'Service', name: k.title, serviceType: 'White-label concierge software', url: `${SITE.origin}${path}`, provider: { '@id': `${SITE.origin}/#organization` } } : null;
  return (
    <Shell path={path} trail={[['Home', '/'], [k.name]]} faq={x?.faq} ld={[path === '/licensing' ? service : cardNode(d)]} wide>
      <Top h1={x?.h1 ?? k.empty.h1} lead={x?.lead ?? k.empty.lead} from={path} cta={x?.cta ?? 'Open the bot'}>{tier && <StillCard tier={tier.key} name={tier.name} />}</Top>
      {x?.sections.map((s) => (
        <Band key={s.h} title={s.h} text={s.text}>
          {s.rows && <dl className="prices key-rows">{s.rows.map((r) => <div key={r.label}><dt>{r.label}{r.note && <small>{r.note}</small>}</dt><dd>{r.value}</dd></div>)}</dl>}
          {s.ticks && <ul className="ticks key-ticks">{s.ticks.map((t) => <li key={t}>{t}</li>)}</ul>}
          {s.steps && <Steps items={s.steps} />}
          {s.table && <KeyTable t={s.table} name={s.h} />}
          {s.link && <p className="after"><Link href={s.link.href}>{s.link.label}</Link></p>}
        </Band>))}
      {x && <section className="band"><div className="wrap split split--top"><div className="sec-head"><h2>Short answers</h2><p>More on the <Link href="/faq">questions page</Link>, and from a person in the bot.</p></div><Faq items={x.faq} /></div></section>}
      {calls?.on && <section className="band" id="book"><div className="wrap split split--top"><div className="sec-head"><h2>{BOOK.h}</h2><p>{BOOK.text(calls.minutes)}</p></div><BookCall s={calls} /></div></section>}
      {ask && <section className="band band--end" id="ask"><div className="wrap split split--top"><div className="sec-head"><h2>Tell us about your business</h2><p>What you offer, and where your customers are. A person writes back by email.</p></div><div className="card"><LeadForm form="licensing" path={path} withMessage /></div></div></section>}
    </Shell>
  );
}
