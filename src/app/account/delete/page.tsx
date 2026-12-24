import Link from 'next/link';
import '@/styles/comms.css';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { CardNav, Section } from '@/features/card/ui';
import { pts } from '@/features/card/format';
import { whenUtc } from '@/lib/dates';
import { call } from '@/lib/db/repo';
import { getHolder } from '@/server/account';
import { deleteCancelAction, deleteRequestAction } from '@/server/actions/account';
import type { DeleteState } from '@/server/deletion';

export const metadata = { title: 'Delete your account' };
const ERASED = ['Your email address, Telegram link, password, PIN and recovery codes', 'Your messages, cases, reviews and the files you sent', 'Your shipping address, devices, sessions and deposit addresses', 'Your cards: they end and the card issuer closes them', 'Your points'];

export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  const s = await call<DeleteState>('ch_delete_state', { p_sid: h.sid });
  const blockers = s.blockers.length > 0 && <Section title={s.due_at ? 'Settle this before the day' : 'Settle this first'}>
    <ul className="blockers">{s.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
    <p className="muted">You can ask now. Nothing is erased while one of these is open. <Link href="/account/cases">Ask support</Link></p></Section>;
  return (<>
    <p className="kicker">Your data</p><h1>Delete your account</h1>
    <CardNav here="/account/delete" />
    {s.due_at ? <>
      <div className="card" data-testid="deletion"><h2>Your account will be deleted on {whenUtc(s.due_at)}</h2>
        <p>Until then everything works as before, and you can stop it. Changed your mind? One tap keeps everything.</p>
        {!h.view_as && <ActionForm action={deleteCancelAction} submit="Stop the deletion"><input type="hidden" name="stop" value="1" /></ActionForm>}</div>
      {blockers}</> : <>
      <p className="lead">Your account is erased {s.days} days after you ask. You can stop it until then.</p>
      <Section title="What is erased"><ul className="blockers">{ERASED.map((x) => <li key={x}>{x}{x === 'Your points' && s.points > 0 ? `: ${pts(s.points)}. Use them first` : ''}</li>)}</ul></Section>
      <Section title="What stays"><p>The money records we must keep: top-ups, card payments, balance and points entries and invoices. They hold no name, email, Telegram link or address. <Link href="/delete-account">More about it</Link></p></Section>
      {blockers}
      {!h.view_as && <div className="card"><h2>Ask for the deletion</h2><ActionForm action={deleteRequestAction} submit="Delete my account">
        <div className="field"><label className="label" htmlFor="del-confirm">Type DELETE to confirm</label><input className="input" id="del-confirm" name="confirm" autoComplete="off" autoCapitalize="characters" required maxLength={10} /></div></ActionForm></div>}</>}
    <p style={{ marginTop: 24 }}><Link href="/account">Back to your account</Link></p>
  </>);
}
