import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { getHolder, hGet } from '@/server/account';
import { cardAct, recoveryCodesAction } from '@/server/actions/card';
import { CardNav, Footer, Section } from '@/features/card/ui';
import { at, future } from '@/features/card/format';

export const metadata = { title: 'Security' };
interface S { pin_set: boolean; pin_locked_until: string | null; recovery_left: number; last_sign_in_at: string | null; money_out_hold_until: string | null; telegram: boolean; email: string | null; low_balance_usd: number; sessions: Array<{ id: string; created_at: string; last_seen_at: string }>; reveals: Array<{ ok: boolean; at: string }> }
const Hidden = ({ op }: { op: string }) => <><input type="hidden" name="_op" value={op} /><input type="hidden" name="_path" value="/account/security" /></>;
export default async function Page({ searchParams }: { searchParams: Promise<{ recovered?: string }> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const [s, sp] = await Promise.all([hGet<S>(h, 'security'), searchParams]);
  const ro = h.view_as;
  return (<>
    <p className="kicker">Your account</p><h1>Security</h1><CardNav here="/account/security" />
    {sp.recovered && <p className="alert" role="status">You signed in with a recovery code. Money actions wait until {at(s.money_out_hold_until)}. Connect your new Telegram account in <Link href="/account/settings">Settings</Link>.</p>}
    <p className="muted">Last sign-in {at(s.last_sign_in_at) || 'now'}. PiggyBank will never ask for your PIN, CVV or Telegram code, and support never messages you first.</p>
    <Section title="Spending PIN">
      <p className="muted">Your PIN is asked for to see card details, to unfreeze, to raise a limit and for money actions above $500. You type it only here, never in a chat.{future(s.pin_locked_until) ? ` It is locked until ${at(s.pin_locked_until)} after wrong tries.` : ''}</p>
      {!ro && <ActionForm action={cardAct} submit={s.pin_set ? 'Change PIN' : 'Set PIN'}><Hidden op="pin_set" />
        {s.pin_set && <div className="field"><label className="label" htmlFor="old">Current PIN</label><input className="input" id="old" name="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" required /></div>}
        <div className="field"><label className="label" htmlFor="new">New 6-digit PIN</label><input className="input" id="new" name="new_pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="new-password" required /></div>
        <p className="hint">Not all the same digit and not in a row.</p></ActionForm>}
    </Section>
    <Section title="Recovery codes">
      <p className="muted">If you lose your Telegram account, one recovery code signs you in here; money actions then wait 48 hours while you connect a new Telegram account. {s.recovery_left} codes left.</p>
      {!ro && <ActionForm action={recoveryCodesAction} submit={s.recovery_left ? 'Make new codes (the old ones stop working)' : 'Make my recovery codes'}>
        {s.pin_set && <div className="field"><label className="label" htmlFor="rcpin">PIN</label><input className="input" id="rcpin" name="pin" type="password" inputMode="numeric" maxLength={6} autoComplete="off" required /></div>}</ActionForm>}
    </Section>
    <Section title="Low balance alert">
      {!ro && <ActionForm action={cardAct} submit="Save"><Hidden op="low_balance" /><div className="field"><label className="label" htmlFor="lb">Tell me when my balance is under (USD, 0 for off)</label><input className="input" id="lb" name="usd" inputMode="decimal" defaultValue={s.low_balance_usd} required /></div></ActionForm>}
    </Section>
    <Section title="Web sessions">
      <ul>{s.sessions.map((x) => <li key={x.id}>Started {at(x.created_at)}, last seen {at(x.last_seen_at)}{x.id === h.sid ? ' (this one)' : ''}</li>)}</ul>
      {!ro && s.sessions.length > 1 && <ActionForm action={cardAct} submit="Sign out everywhere else" className="inline" small><Hidden op="sessions_end" /></ActionForm>}
    </Section>
    <Section title="Card detail views">{s.reveals.length ? <ul>{s.reveals.map((r, i) => <li key={i}>{at(r.at)}: {r.ok ? 'shown' : 'wrong PIN'}</li>)}</ul> : <p className="muted">Nobody has viewed your card details.</p>}</Section>
    <Footer />
  </>);
}
