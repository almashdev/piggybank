import Link from 'next/link';
import type { SavedReply } from '@/features/portal/Composer';
import { asideWords, CHANNELS, inboxHref, parseOpen, type Channel } from '@/features/portal/inbox';
import { PersonPane, Thread, type Person } from '@/features/portal/Thread';
import { future } from '@/features/card/format';
import { Badge, Head, waited, when } from '@/features/portal/ui';
import { getSession, isAdmin, read } from '@/lib/server/session';
import { settle } from '@/lib/settle';

interface Row { channel: Channel; ref: string; who: string; line: string | null; last_at: string; since: string | null; due: string | null; status: string; owner: string | null; mine: boolean; why?: string | null; also: Channel[]; refs: string[] }
const SHOW: Array<[string, string]> = [['waiting', 'Waiting'], ['mine', 'Mine'], ['all', 'All'], ['aside', 'Set aside']];
export const metadata = { title: 'Inbox' };
export default async function Page({ searchParams }: { searchParams: Promise<{ show?: string; channel?: string; q?: string; open?: string }> }) {
  const sp = await searchParams, show = SHOW.some(([k]) => k === sp.show) ? sp.show! : 'waiting', channel = Object.hasOwn(CHANNELS, sp.channel ?? '') ? sp.channel! : '', at = parseOpen(sp.open), q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 80) : '';
  const [rows, me, replies, person] = await Promise.all([read<Row[]>('staff', 'inbox_all', { show, channel, q, people: '1' }), getSession(), settle(read<SavedReply[]>('staff', 'saved_replies'), [], 'saved replies'),
    at ? settle(read<Person>('staff', 'desk_person', { channel: at.channel, ref: at.ref }), null, 'person') : null]);
  const here = at ? rows.findIndex((r) => r.refs.includes(`${at.channel}:${at.ref}`)) : -1;
  const wait = rows.filter((r, i) => r.since && i !== here), nxt = (here >= 0 ? rows.slice(here + 1).find((r) => r.since) : undefined) ?? wait[0];
  const admin = !!me && isAdmin(me), social = rows.some((r) => r.channel === 'social') || admin;
  return (<div className={`inbox${at ? ' has-open' : ''}`}>
    <Head title="Inbox" purpose="One conversation for each person, over every channel. The longest wait is first." topics={['inbox', 'chat', 'support', 'cases', 'social', 'leads']} />
    <div className="inbox__filters">
      <form action="/staff/inbox" method="get" role="search" className="dl__bar"><label className="dl__q"><span className="label">Search the inbox</span><input className="input" type="search" name="q" defaultValue={q} minLength={2} maxLength={80} enterKeyHint="search" placeholder="A name, an address or words" /></label><button className="btn" type="submit">Search</button></form>
      {q && <p className="hint">{show === 'mine' ? 'Yours' : show === 'aside' ? 'Set aside' : 'Everything'} with &ldquo;{q}&rdquo;{show === 'aside' ? '.' : ', answered or not.'} <Link href={inboxHref({ show, channel })}>Clear the search</Link></p>}
      <nav className="tabs" aria-label="Show">{SHOW.map(([k, l]) => <Link key={k} href={inboxHref({ show: k, channel, q })} aria-current={k === show ? 'page' : undefined}>{l}</Link>)}</nav>
      {show !== 'aside' && <nav className="tabs tabs--small" aria-label="Channel"><Link href={inboxHref({ show, q })} aria-current={channel ? undefined : 'page'}>Every channel</Link>{Object.entries(CHANNELS).filter(([k]) => k !== 'social' || social).map(([k, l]) => <Link key={k} href={inboxHref({ show, channel: k, q })} aria-current={k === channel ? 'page' : undefined}>{l}</Link>)}</nav>}
    </div>
    <div className="desk">
      <section className="desk__list" aria-label="Conversations" data-guide="inbox-list">
        {!rows.length && <p className="empty">{q ? 'Nobody matches. Try fewer letters.' : show === 'waiting' ? 'Nobody is waiting. Every message is answered.' : show === 'mine' ? 'You have no conversations yet. A chat becomes yours when you answer it.' : show === 'aside' ? 'Nothing was set aside. Emails that no person wrote wait here, each with the reason.' : 'No conversations yet.'}</p>}
        <ul>{rows.map((r, i) => <li key={r.channel + r.ref} data-row><Link href={inboxHref({ show, channel, q, open: `${r.channel}:${r.ref}` })} aria-current={i === here ? 'true' : undefined}>
          <span className="desk__who" data-layout-ok>{r.who}</span><span className="desk__time">{r.due && !future(r.due) ? <Badge status="late" /> : r.since ? waited(r.since) : when(r.last_at)}</span>
          <span className="desk__line" data-layout-ok>{r.line ?? 'No text'}</span><span className="desk__meta">{[r.channel, ...r.also].map((c) => CHANNELS[c]).join(', ')}{r.status === 'aside' ? ` · ${show === 'aside' ? '' : 'set aside: '}${asideWords(r.why)}` : r.since ? '' : ' · answered'}{r.owner ? ` · ${r.owner}` : ''}</span></Link></li>)}</ul>
      </section>
      <section className="desk__thread" aria-label="Conversation">
        {at ? <><Link className="btn btn--sm desk__back" href={inboxHref({ show, channel, q })}>Back to the list</Link>
          <Thread key={`${at.channel}:${at.ref}`} channel={at.channel} id={at.ref} path="/staff/inbox" admin={admin} replies={replies} person={person} next={nxt ? inboxHref({ show, channel, q, open: `${nxt.channel}:${nxt.ref}` }) : undefined} href={(open) => inboxHref({ show, channel, q, open })} /></>
          : <p className="empty desk__none">Choose a conversation from the list.</p>}
      </section>
      {at && <aside className="desk__person" aria-label="Person"><PersonPane p={person} at={at} me={me?.staff_id ?? ''} admin={admin} /></aside>}
    </div>
  </div>);
}
