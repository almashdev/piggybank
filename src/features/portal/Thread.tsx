import { replyNote, type Reach } from './reply-note';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { read } from '@/lib/server/session';
import { settle } from '@/lib/settle';
import { LeadEmailBox } from '@almash/kit/ui/lead-email-box';
import '@almash/kit/ui/lead-email.css';
import { emailLead } from '@/server/actions/portal';
import { label, usd } from '@/features/card/format';
import { CaseCard, type Case } from './CaseCard';
import { Composer, type SavedReply } from './Composer';
import { asideWords, CHANNELS, maybeCustomer, pageName, type Channel } from './inbox';
import { leadTurn, who, type Lead } from './lists';
import { Badge, Do, waited, when } from './ui';

interface Tg { chat: { chat_id: string; username: string | null; first_name: string | null; status: string; lead_id: string | null }; messages: Array<{ id: number; at: string; direction: 'in' | 'out'; body: string; auto: boolean; send_status: string | null; error: string | null; by: string | null; files?: Array<{ id: string; name: string; type: string }> | null }> }
interface Mail { thread: { id: string; address: string; name: string | null; subject: string; status: string; why: string | null; began: string | null }; messages: Array<{ id: number; at: string; direction: 'in' | 'out'; body: string; whole: string | null; note: string | null; auto: boolean; why: string | null; proven: boolean; by: string | null; send_status: string | null; files?: Array<{ id: string; name: string; type: string }> | null }> }
interface Web { chat: { id: string; status: string; ai: boolean; path: string | null; created_at: string; lead_id: string | null; contact_email?: string | null; contact_telegram?: string | null }; messages: Array<{ id: number; at: string; sender: 'visitor' | 'staff' | 'ai' | 'system'; body: string; by: string | null }> }
interface Hold { cardholder: { id: string; email: string | null; status: string; reach?: Reach }; messages: Array<{ id: number; at: string; direction: 'in' | 'out'; body: string; by: string | null; photos?: string[] }> }
interface Soc { id: string; channel_name: string; kind: string; author: string; body: string; at: string; why: string | null; status: string; reply_text: string | null; auto: boolean; by: string | null; replied_at: string | null; due_at: string | null; error: string | null }
export interface Person { linked?: { by: string | null; at: string } | null; guess?: { id: string; name: string } | null; taken?: string | null; mine?: boolean; may_take?: boolean; waits?: boolean; done?: boolean;
  threads?: Array<{ channel: Channel; ref: string; since: string | null; last_at: string; line: string | null }>; unconfirmed?: boolean; by_address?: boolean; business?: { id: string; name: string } | null; lead: Lead | null; /** beside an email only who it is: nothing that is in the account */ holder: { id: string; name: string; person_only: boolean; status?: string; tier?: string; balance_cents?: number; joined?: string; cards?: number; cases?: Array<{ id: string; number: string; type: string; status: string }> } | null }
const WHO = { visitor: 'Visitor', staff: 'Team', ai: 'Assistant (automatic)', system: 'Shown to the visitor' };
const Bubble = ({ out, body, small, children }: { out: boolean; body: string; small: string; children?: ReactNode }) => <p className={`bubble${out ? ' bubble--out' : ''}`}>{body}{children}<small>{small}</small></p>;
/** Photos a cardholder sent to support, and photos or files sent to the bot: opened from the message itself. */
export const Photos = ({ ids }: { ids?: string[] }) => (ids?.length ? <span className="bubble-files">{ids.map((id, i) => <a key={id} href={`/staff/support-photo/${id}`}>{ids.length > 1 ? `Open photo ${i + 1}` : 'Open the photo'}</a>)}</span> : null);
const Files = ({ files }: { files?: Array<{ id: string; name: string; type: string }> | null }) => (files?.length ? <span className="bubble-files">{files.map((f) => <a key={f.id} href={`/staff/inbox/file/${f.id}`} download>{f.type === 'application/pdf' ? 'Open the PDF' : 'Open the photo'}{f.name === 'photo' ? '' : `: ${f.name}`}</a>)}</span> : null);
export const first = (n: string | null | undefined) => { const w = (n ?? '').trim(); return !w || w.includes('@') || /^(Telegram|Website) /.test(w) ? 'there' : w.split(/\s+/)[0]!; };

const MAIL_PROOF = 'Anybody can write an address in an email. Say nothing about an account: ask them to sign in and write from Support, or from the bot.';
const MAIL_SENT: Record<string, string> = { queued: 'on its way', failed: 'not sent', suppressed: 'not sent: this address is blocked', bounced: 'it came back: the address does not work' };
const BLOCK_MAIL = 'Emails from this address are thrown away until you reopen the conversation.';
/** Every conversation of this person, when there is more than one. */
function Theirs({ person, channel, id, href }: { person: Person | null; channel: Channel; id: string; href?: (open: string) => string }) {
  const t = person?.threads ?? [];
  if (!href || t.length < 2) return null;
  const many = (c: Channel) => t.filter((x) => x.channel === c).length > 1;
  return <nav className="tabs tabs--small" aria-label="Their conversations">{t.map((x) => <Link key={x.channel + x.ref} href={href(`${x.channel}:${x.ref}`)} aria-current={x.channel === channel && x.ref === id ? 'page' : undefined}>{CHANNELS[x.channel]}{many(x.channel) ? `, ${when(x.last_at)}` : ''}{x.since ? ` · waits ${waited(x.since)}` : ''}</Link>)}</nav>;
}
/** Who has this conversation, and whether it still needs an answer. Nothing here is sent to the person. at: the newest message on the screen, so one that
 * comes while they read still waits. A lead is taken with the rules of the Leads page. */
function Marks({ person: p, channel, id, path, at, children }: { person: Person | null; channel: Channel; id: string; path: string; at?: string; children?: ReactNode }) {
  const set = (act: string) => ({ channel, ref: id, do: act }), mine = ['telegram', 'email', 'chat', 'support', 'lead'].includes(channel);
  return (<>{p?.taken && !p.mine && <p className="hint">{p.taken} has this conversation. Ask before you answer.</p>}
    <div className="acts">{mine && p && (p.mine ? <Do name="inbox_mark" path={path} set={set('give_back')} submit="Give it back" done="Given back. Anyone can answer." />
      : p.may_take !== false && <Do name="inbox_mark" path={path} set={{ ...set('take'), from: p.taken ?? '' }} submit={p.taken ? `Take it from ${p.taken}` : 'Take it'} done="Yours. The agents leave it to you." confirm={p.taken ? `${p.taken} has this conversation now. It becomes yours.` : undefined} />)}
      {p?.waits && <Do name="inbox_mark" path={path} set={{ ...set('no_answer'), at: at ?? '' }} submit="No answer needed" done="It waits no more. Their next message brings it back." />}
      {p?.done && <Do name="inbox_mark" path={path} set={set('answer_again')} submit="It needs an answer after all" done="It waits again." />}{children}</div></>);
}

/** The middle pane: the messages of one conversation, whatever the channel, with the channel's own actions and the one reply box. */
export async function Thread(p: { channel: Channel; id: string; path: string; admin: boolean; replies: SavedReply[]; next?: string; person: Person | null; href?: (open: string) => string }) {
  return <><Theirs person={p.person} channel={p.channel} id={p.id} href={p.href} />{await Conversation(p)}</>;
}
async function Conversation({ channel, id, path, admin, replies, next, person }: Parameters<typeof Thread>[0]) {
  const gone = <p className="empty">This conversation is not here any more. Choose another one from the list.</p>;
  const box = { path, draft: `${channel}-${id}`, replies, next, vars: { name: first(person?.lead?.name) } };
  if (channel === 'telegram') {
    const t = await read<Tg | null>('staff', 'inbox_thread', { chat_id: id });
    if (!t) return gone;
    const name = t.chat.username ? `@${t.chat.username}` : t.chat.first_name || 'Telegram user';
    return (<><header className="desk__head"><h2>{name}</h2><p className="tags"><Badge status="telegram" /><Badge status={t.chat.status} /></p></header>
      <div className="desk__log" aria-label="Messages" role="log">{t.messages.map((m) => <Bubble key={m.id} out={m.direction === 'out'} body={m.body} small={`${m.direction === 'in' ? 'Them' : m.auto ? 'Bot' : m.by ?? 'Team'} · ${when(m.at)}${m.direction === 'out' && m.send_status !== 'sent' ? ` · ${m.send_status}${m.error ? `: ${m.error}` : ''}` : ''}`}><Files files={m.files} /></Bubble>)}</div>
      {t.chat.status !== 'blocked' && <Composer {...box} name="inbox_reply" set={{ chat_id: id }} max={4096} submit="Send in Telegram" vars={{ name: first(t.chat.first_name) }} />}
      <Marks person={person} channel={channel} id={id} path={path} at={t.messages.at(-1)?.at}>{t.chat.status === 'open' ? <Do name="inbox_set_status" path={path} set={{ chat_id: id, status: 'closed' }} submit="Close chat" done="Closed." /> : <Do name="inbox_set_status" path={path} set={{ chat_id: id, status: 'open' }} submit="Reopen" done="Open again." />}
        {t.chat.status !== 'blocked' && <Do name="inbox_set_status" path={path} set={{ chat_id: id, status: 'blocked' }} submit="Block this chat" done="Blocked." confirm="The bot stops answering this person and nobody can write to them until you reopen the chat." />}</Marks></>);
  }
  if (channel === 'email') {
    const t = await read<Mail | null>('staff', 'mail_thread', { id });
    if (!t) return gone;
    const m = t.thread, aside = m.status === 'aside', act = (set: Record<string, string>, submit: string, done: string, confirm?: string) => <Do name="mail_set_status" path={path} set={{ id, ...set }} submit={submit} done={done} confirm={confirm} />;
    return (<><header className="desk__head"><h2>{m.subject || 'No subject'}</h2><p className="tags"><Badge status="email" /><Badge status={aside ? 'set aside' : m.status} /></p>
      <p className="hint">{m.name ? `${m.name}, ` : ''}{m.address}{m.began ? `. They answer our email "${m.began}"` : ''}</p>
      {aside ? <p>{asideWords(m.why)}. Nobody is waiting for an answer, so there is no to-do.</p> : <p className="hint">{MAIL_PROOF}</p>}</header>
      <div className="desk__log" role="log" aria-label="Messages">{t.messages.map((x) => <div key={x.id}><Bubble out={x.direction === 'out'} body={x.body} small={`${x.direction === 'in' ? (x.auto ? asideWords(x.why) : 'Them') : x.by ?? 'Team'} · ${when(x.at)}${x.direction === 'in' ? (x.proven ? '' : ' · sender not proven') : x.send_status === 'sent' ? '' : ` · ${MAIL_SENT[x.send_status ?? ''] ?? x.send_status}`}`}><Files files={x.files} /></Bubble>
        {x.note && <p className="hint">{x.note}</p>}{x.whole && <details className="mail-whole"><summary>Show the whole email</summary><pre>{x.whole}</pre></details>}</div>)}</div>
      {aside ? maybeCustomer(m.why) && <div className="acts"><Do name="mail_customer" path={path} set={{ id }} submit="This is a customer" done="It waits for an answer now." />{act({ status: 'blocked' }, 'Block this address', 'Blocked.', BLOCK_MAIL)}</div> : <>
        {m.status !== 'blocked' && <Composer {...box} name="mail_reply" set={{ id }} max={10000} submit="Send by email" vars={{ name: first(m.name) }} note={`It goes to ${m.address}.`} />}
        <Marks person={person} channel={channel} id={id} path={path} at={t.messages.at(-1)?.at}>{m.status === 'open' ? act({ status: 'closed' }, 'Close the conversation', 'Closed.') : act({ status: 'open' }, 'Reopen', 'Open again.')}{m.status !== 'blocked' && act({ status: 'blocked' }, 'Block this address', 'Blocked.', BLOCK_MAIL)}</Marks></>}</>);
  }
  if (channel === 'chat') {
    const t = await read<Web | null>('staff', 'chat', { id });
    if (!t) return gone;
    return (<><header className="desk__head"><h2>{person?.lead?.name ?? person?.lead?.email ?? 'Website visitor'}</h2><p className="tags"><Badge status="website chat" /><Badge status={t.chat.status} />{t.chat.ai && <Badge status="assistant answering" />}</p><p className="hint">Started {when(t.chat.created_at)} on {pageName(t.chat.path, 'the site')}. After your first reply the automatic assistant stays out of this chat.</p>
      {(t.chat.contact_email || t.chat.contact_telegram) && <p>{[t.chat.contact_email && `Left an email: ${t.chat.contact_email}. An answer they do not see here goes there by itself.`, t.chat.contact_telegram && `Telegram name: @${t.chat.contact_telegram}. Write to them there only if they asked for it.`].filter(Boolean).join(' ')}</p>}</header>
      <div className="desk__log" role="log" aria-label="Messages">{t.messages.map((m) => <Bubble key={m.id} out={m.sender !== 'visitor'} body={m.body} small={`${m.sender === 'staff' ? m.by ?? 'Team' : WHO[m.sender]} · ${when(m.at)}`} />)}</div>
      <Composer {...box} name="chat_reply" set={{ id }} max={2000} submit="Send reply" />
      <Marks person={person} channel={channel} id={id} path={path} at={t.messages.at(-1)?.at}>{t.chat.status === 'open' && <Do name="chat_close" path={path} set={{ id }} submit="Close chat" done="Closed." />}</Marks></>);
  }
  if (channel === 'support') {
    const t = await read<Hold | null>('staff', 'cardholder', { id });
    if (!t) return gone;
    return (<><header className="desk__head"><h2>{person?.holder?.name ?? t.cardholder.email ?? 'Cardholder'}</h2><p className="tags"><Badge status="support" /></p></header>
      <div className="desk__log" role="log" aria-label="Messages">{t.messages.map((m) => <Bubble key={m.id} out={m.direction === 'out'} body={m.body} small={`${m.direction === 'in' ? 'Cardholder' : m.by ?? 'Team'} · ${when(m.at)}`}><Photos ids={m.photos} /></Bubble>)}</div>
      {t.cardholder.status === 'active' ? <Composer {...box} name="cardholder_reply" set={{ id }} max={4000} submit="Send reply" note={replyNote(t.cardholder.reach)} /> : <p className="hint">This account is closed.</p>}
      <Marks person={person} channel={channel} id={id} path={path} at={t.messages.at(-1)?.at} /></>);
  }
  if (channel === 'case') {
    const k = (await read<Case[]>('staff', 'card_cases', { id, status: '' }))[0];
    if (!k) return gone;
    return (<><header className="desk__head"><h2>{k.number} · {label(k.type)}</h2><p className="hint">{person?.holder?.name}</p></header><CaseCard k={k} admin={admin} path={path} replies={replies} next={next} heading={false} name={first(person?.lead?.name)} /></>);
  }
  if (channel === 'lead') {
    const d = await read<{ lead: Lead; notes: Array<{ at: string; body: string; by: string | null }> } | null>('staff', 'lead', { id });
    if (!d) return gone;
    const l = d.lead, sent = d.notes.filter((n) => n.body.startsWith('Emailed: ')).reverse();
    return (<><header className="desk__head"><h2>{who(l)}</h2><p className="tags"><Badge status="contact form" /><Badge status={l.status} /></p><p className="hint">Written on {pageName(l.path, 'the site')}. Your answer goes by email; their answer to it goes to our mailbox, not here.</p></header>
      <div className="desk__log" role="log" aria-label="Messages">{l.message && <Bubble out={false} body={l.message} small={`${who(l)} · ${when(l.created_at)}`} />}{sent.map((n) => <Bubble key={n.at} out body={n.body.slice(9)} small={`${n.by ?? 'Team'} · ${when(n.at)} · by email`} />)}</div>
      {l.email ? <LeadEmailBox to={l.email} send={emailLead.bind(null, id)} /> : <p className="hint">They left no email address. Look at the lead for another way to reach them.</p>}
      <Marks person={person} channel={channel} id={id} path={path} at={l.last_in_at}><Link className="btn btn--sm" href={`/staff/leads/${id}`}>Open the lead</Link></Marks></>);
  }
  const m = (await settle(read<Soc[]>('staff', 'social_inbox', { status: 'all' }), [], 'social inbox')).find((x) => x.id === id);
  if (!m) return gone;
  return (<><header className="desk__head"><h2>{m.author}</h2><p className="tags"><Badge status={m.channel_name} /><Badge status={m.kind === 'dm' ? 'direct message' : 'comment'} /><Badge status={m.status} /></p>{m.why && <p className="hint">{m.why}</p>}</header>
    <div className="desk__log" role="log" aria-label="Messages"><Bubble out={false} body={m.body} small={`${m.author} · ${when(m.at)}${m.due_at && m.status === 'open' ? ` · reply by ${when(m.due_at)}` : ''}`} />{m.reply_text && <Bubble out body={m.reply_text} small={`${m.auto ? 'AI reply' : m.by ?? 'Team'} · ${when(m.replied_at)}${m.error ? ` · ${m.error}` : ''}`} />}</div>
    {m.status === 'open' && <><Composer {...box} name="social_inbox_reply" set={{ id }} max={1000} submit="Send reply" /><div className="acts"><Do name="social_inbox_close" path={path} set={{ id }} submit="Close, no reply needed" done="Closed." /></div></>}</>);
}

/** The right pane: who this is, across the lead and the cardholder account. */
export function PersonPane({ p, at, me, admin }: { p: Person | null; at: { channel: Channel; ref: string }; me: string; admin: boolean }) {
  const l = p?.lead, h = p?.holder, b = p?.business, turn = l ? leadTurn(l, me, admin) : null, set = (act: string) => ({ channel: at.channel, ref: at.ref, do: act });
  const all = h ? `/staff/cardholders/${h.id}?tab=history` : l ? `/staff/leads/${l.id}#history` : null;
  return (<>
    {p?.guess && <section><h3>The same person?</h3><p>{p.by_address ? 'This came from the address of ' : 'They typed the address or name of '}<Link href={`/staff/cardholders/${p.guess.id}`}>{p.guess.name}</Link>. {p.by_address ? 'The address is not verified: anybody can write one in an email. Ask something only they know.' : 'Anyone can type it, so ask something only they know.'}</p>
      <div className="acts"><Do name="inbox_mark" path="/staff/inbox" set={{ ...set('link'), holder: p.guess.id }} submit="Yes, link them" done="Linked. It is one conversation now." /><Do name="inbox_mark" path="/staff/inbox" set={{ ...set('not_them'), holder: p.guess.id }} submit="Not them" done="Kept apart." quiet /></div></section>}
    {p?.by_address && b && <p className="hint">Found by the email address only. That is no proof that the owner of the account wrote this.</p>}
    {!l && !h && !b && !p?.guess && <p className="hint">Nothing is known about this person yet. They become a lead when they leave an email or start the bot.</p>}
    {(h?.person_only || l?.person_only) && <p className="tags"><Badge status="only a person writes" /></p>}
    {h && <section><h3>Cardholder</h3><p><Link href={`/staff/cardholders/${h.id}`}>{h.name}</Link></p>
      {h.tier && <dl className="pairs"><div><dt>Tier</dt><dd>{label(h.tier)}</dd></div><div><dt>Balance</dt><dd>{usd(h.balance_cents ?? 0)}</dd></div><div><dt>Cards</dt><dd>{h.cards}</dd></div><div><dt>Status</dt><dd>{label(h.status ?? '')}</dd></div></dl>}
      {!!h.cases?.length && <ul className="plain">{h.cases.map((k) => <li key={k.id}><Link href={`/staff/cases?id=${k.id}`}>{k.number}</Link> {label(k.type)}, {label(k.status).toLowerCase()}</li>)}</ul>}
      {p?.linked && <><p className="hint">{p.linked.by ?? 'A colleague'} linked this conversation. {p.by_address ? 'The address is not verified' : 'The person is not signed in here'}: say nothing about the account.</p><Do name="inbox_mark" path="/staff/inbox" set={set('unlink')} submit="Undo the link" done="Apart again." quiet /></>}</section>}
    {b && <section><h3>Business</h3><p>{b.name}</p></section>}
    {l && <section><h3>Lead</h3><p><Link href={`/staff/leads/${l.id}`}>{l.name || l.email || (l.telegram_username ? `@${l.telegram_username}` : 'Telegram lead')}</Link></p><p className="tags"><Badge status={l.status} /><Badge status={l.level} /></p>{l.why && <p className="hint">{l.why}</p>}
      {p?.unconfirmed && <p className="hint">Address not confirmed. It was typed in a form. Say nothing about an account until the person signs in.</p>}
      <p className="hint">{l.owner ? `Owner: ${l.owner}. They answer this person; an Admin may step in.` : 'No owner yet.'}{turn?.line ? ` ${turn.line}` : ''}</p>{!l.owner_id && at.channel !== 'lead' && !turn?.locked && <Do name="lead_claim" path="/staff/inbox" set={{ id: l.id }} submit="Claim this lead" done="Yours." />}</section>}
    {all && <p><Link href={all}>Messages and history</Link></p>}
  </>);
}
