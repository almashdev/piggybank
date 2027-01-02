import Link from 'next/link';
import { stop } from '@almash/kit/time';
import { Do, when } from '@/features/portal/ui';
import { usd } from './format';
import { mergeRows, mergeStep, type MergeView } from './merge';

/** Account actions of a cardholder: join a second account of the same person into this one. The person confirms both; an Admin joins; a second Admin approves when one of them holds money. */
export function MergeAccounts({ m, id, admin, active, path }: { m: MergeView; id: string; admin: boolean; active: boolean; path: string }) {
  const o = m.open, stays = o?.keep.id === id;
  if (m.into) return <section className="panel"><h2>Joined to another account</h2><p>This account is part of <Link href={`/staff/cardholders/${m.into}`}>{m.into_name ?? 'another account'}</Link> now. Its cards, balance, points and history are there. It cannot be opened again by itself.</p></section>;
  return (<section className="panel"><h2>Two accounts of one person</h2>
    {m.joined.map((x) => <p key={x.id} className="ok-note"><Link href={`/staff/cardholders/${x.id}`}>Another account</Link> was joined to this one by {x.by ?? 'a former member'}{x.approver ? `, approved by ${x.approver}` : ''}, {when(x.at)}: {usd(x.moved.balance_cents)}, {x.moved.points.toLocaleString('en-CA')} points, {x.moved.cards} {x.moved.cards === 1 ? 'card' : 'cards'}.</p>)}
    {m.emails.length > 0 && <p className="hint">Also signs in with {m.emails.join(', ')}.</p>}
    {o ? <>
      <p>{stays ? 'This account stays. ' : 'This account goes into '}<Link href={`/staff/cardholders/${stays ? o.drop.id : o.keep.id}`}>{stays ? 'The other one' : 'the other one'}</Link>{stays ? ` (${o.drop.name}) goes into it.` : ` (${o.keep.name}).`} {mergeStep(o)}</p><p className="hint">Asked by {o.by ?? 'a former member'}: {stop(o.reason)} It ends by itself on {stop(when(o.expires_at))}</p>
      <div className="scroll scroll--rows"><table className="tbl"><thead><tr><th scope="col">What</th><th scope="col">The account that stays</th><th scope="col">The account that goes</th><th scope="col">After</th></tr></thead>
        <tbody>{mergeRows(o.keep, o.drop).map(([what, k, d, after]) => <tr key={what}><td data-label="What">{what}</td><td data-label="The account that stays">{k}</td><td data-label="The account that goes">{d}</td><td data-label="After"><strong>{after}</strong></td></tr>)}</tbody></table></div>
      {o.why.length > 0 && <div className="alert"><p>They cannot be joined now:</p><ul>{o.why.map((w) => <li key={w}>{w}</li>)}</ul></div>}
      {admin && o.status !== 'waiting' && <div className="row">{o.status === 'proven' && !o.why.length && <Do tier="admin" name="merge_do" path={path} set={{ id: o.id }} submit="Join the two accounts" confirm={`${stays ? 'The other account' : 'This account'} closes and signs out everywhere. Everything it has moves to ${stays ? 'this one' : 'the other one'}. This cannot be undone.${o.money ? ' One of them holds money or points, so a second Admin approves it first.' : ''}`} />}
        <Do tier="admin" name="merge_stop" path={path} set={{ id: o.id }} submit="Stop it" done="Stopped. Nothing changed." /></div>}</>
      : admin && active ? <><p className="hint">For a person who has two accounts, such as one by email and one by Telegram. They confirm it from both: an email address or a name alone proves nothing. This account stays, the other one goes into it.</p>
        <Do tier="admin" name="merge_ask" path={path} set={{ id }} submit="Ask the person to confirm" inline={false}><label className="label" htmlFor="mo">The other account: its full email address, Telegram name or referral code</label><input className="input" id="mo" name="other" required maxLength={254} autoComplete="off" />
          <label className="label" htmlFor="mr">How you know that both belong to one person</label><input className="input" id="mr" name="reason" required minLength={5} maxLength={300} /></Do></>
        : !m.joined.length && <p className="hint">{active ? 'Only an Admin can join two accounts.' : 'This account is closed.'}</p>}</section>);
}
