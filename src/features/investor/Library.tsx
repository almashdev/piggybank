import Link from 'next/link';
import type { FeedItem } from '@almash/kit/src/investor/index.ts';
import type { Deck } from '@almash/kit/src/learn/index.ts';
import type { Doc } from '@/content/investor-library';
import { READING } from '@/content/investor-library';
import { longDate } from '@/lib/dates';

/** The documents written on this site, as links. */
export const ReadingList = ({ base }: { base: string }) => (<section className="lr-card"><h2 className="lr-h2">Read here</h2><ul className="iv-docs iv-read">{READING.map((d) => <li key={d.slug}>
  <span className="iv-doc"><span className="iv-doc-title">{d.title}</span><span className="lr-small lr-muted">{d.lead} As of {longDate(d.asOf)}.</span></span><a className="lr-btn iv-open" href={`${base}/${d.slug}`}>Read</a></li>)}</ul></section>);

/** `sources` names the repo files behind each part: for an Admin who checks it, never for an investor. */
export const DocView = ({ d, sources = false }: { d: Doc; sources?: boolean }) => (<div className="lr"><h1 className="lr-h1">{d.title}</h1><p className="lr-lead">{d.lead}</p><p className="lr-small lr-muted">As of {longDate(d.asOf)}. &quot;To confirm&quot; marks a number nobody has confirmed yet.</p>
  {d.parts.map((x) => <section className="lr-card" key={x.h}><h2 className="lr-h2">{x.h}</h2>{x.p?.map((t) => <p key={t}>{t}</p>)}{x.list && <ul>{x.list.map((t) => <li key={t}>{t}</li>)}</ul>}
    {x.table && <div className="iv-table" tabIndex={0} role="group" aria-label={x.h}><table><thead><tr>{x.table.head.map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead><tbody>{x.table.rows.map((r) => <tr key={r[0]}>{r.map((t, i) => (i ? <td key={i} data-label={x.table!.head[i]}>{t}</td> : <th key={i} scope="row">{t}</th>))}</tr>)}</tbody></table></div>}
    {sources && x.source && <p className="lr-small lr-muted">Source: {x.source}</p>}</section>)}</div>);

/** The pitch deck as an investor reads it: the slides only. The kit's DeckView names our release files, so it stays with the Admins. */
export const PitchDeck = ({ deck, updates }: { deck: Deck; updates: FeedItem[] }) => (<div className="lr"><h1 className="lr-h1">{deck.title}</h1><p className="lr-small lr-muted">As of {longDate(deck.asOf)}. &quot;To confirm&quot; marks a number nobody has confirmed yet.</p>
  <div className="lr-deck">{deck.slides.map((s, i) => <section key={s.title} className={`lr-slide lr-slide-${s.kind}`} aria-label={`Slide ${i + 1}`}>
    <p className="lr-small lr-muted">{i + 1} of {deck.slides.length}</p><h2 className="lr-slide-title">{s.title}</h2>
    {s.kind === 'title' && s.subtitle && <p className="lr-lead">{s.subtitle}</p>}{s.kind === 'text' && <p className="lr-lead">{s.body}</p>}
    {s.kind === 'points' && <ul className="lr-points">{s.points.map((p) => <li key={p}>{p}</li>)}</ul>}
    {s.kind === 'figures' && <dl className="lr-figs">{s.figures.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd><dd className="lr-small lr-muted">Source: {f.source}</dd></div>)}</dl>}
    {s.kind === 'updates' && <><ul className="lr-points">{updates.slice(0, s.count ?? 3).map((u) => <li key={u.id}><strong>{u.title}</strong>{u.date ? `, ${longDate(u.date)}` : ''}: {u.points[0]}</li>)}</ul><p><Link href="/investor/updates">Every update</Link></p></>}
    {s.note && <p className="lr-small lr-muted">{s.note}</p>}</section>)}</div></div>);
