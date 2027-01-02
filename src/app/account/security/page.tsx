import { stop } from '@almash/kit/time';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { getHolder, hGet } from '@/server/account';
import { proofNeed } from '@/server/account-security';
import { call } from '@/lib/db/repo';
import { ProofField } from '@/features/account/ProofField';
import { MergeConfirm } from '@/features/account/MergeConfirm';
import { beforeRemove, type MoreEmail, type MyMerge } from '@/features/card/merge';
import { PasskeyAdd, PasskeyRemove, type PasskeyRow } from '@/features/account/Passkey';
import { emailRemoveAction } from '@/server/actions/account';
import { cardAct, recoveryCodesAction } from '@/server/actions/card';
import { Fold, Footer, Section } from '@/features/card/ui';
import { at, future } from '@/features/card/format';

export const metadata = { title: 'Security' };
interface S { merge: MyMerge | null; more_emails: MoreEmail[]; pin_set: boolean; pin_locked_until: string | null; recovery_left: number; last_sign_in_at: string | null; money_out_hold_until: string | null; telegram: boolean; email: string | null; low_balance_usd: number; reveals: Array<{ ok: boolean; at: string }>; code_name: string; email_change: { to: string; at: string } | null }
interface Sess { id: string; device: string; place: string | null; created_at: string; last_seen_at: string; current: boolean }
const Hidden = ({ op }: { op: string }) => <><input type="hidden" name="_op" value={op} /><input type="hidden" name="_path" value="/account/security" /></>;
export default async function Page({ searchParams }: { searchParams: Promise<{ recovered?: string }> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const ro = h.view_as;
  const [s, sess, sp, n, keys] = await Promise.all([hGet<S>(h, 'security'), hGet<Sess[]>(h, 'sessions_list'), searchParams, ro ? null : proofNeed(h), ro ? [] : call<PasskeyRow[]>('ch_passkeys', { p_sid: h.sid })]);
  return (<>
    <h1>Security</h1>
    {sp.recovered && <p className="alert is-info" role="status">You signed in with a recovery code. Your old PIN, password and passkeys are removed: set a new PIN below. Money actions wait until {stop(at(s.money_out_hold_until))} Connect your new Telegram account in <Link href="/account/settings">Settings</Link>, then make new codes.</p>}
    {s.merge && n && <MergeConfirm m={s.merge} n={n} />}
    {s.email_change && <div className="card" role="status"><p><strong>Your email address changes on {at(s.email_change.at)}</strong> to <span className="mono">{s.email_change.to}</span>. Money actions wait until then.</p>
      {!ro && <ActionForm action={cardAct} submit="Keep my old address" className="inline" small><Hidden op="email_change_cancel" /></ActionForm>}</div>}
    <p className="muted">Last sign-in {at(s.last_sign_in_at) || 'now'}. PiggyBank will never ask for your PIN, CVV or Telegram code, and support never messages you first.</p>
    <Section title="Spending PIN">
      <p className="muted">Your PIN is asked for to see card details, to unfreeze, to raise a limit and for money actions above $500. You type it only here, never in a chat.{future(s.pin_locked_until) ? ` It is locked until ${at(s.pin_locked_until)} after wrong tries.` : ''}</p>
      {!ro && <ActionForm action={cardAct} submit={s.pin_set ? 'Change PIN' : 'Set PIN'}><Hidden op="pin_set" />
        {s.pin_set && <div className="field"><label className="label" htmlFor="old">Current PIN</label><input className="input" id="old" name="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" required /></div>}
        {n && !s.pin_set && <ProofField n={n} id="pin-proof" first />}
        <div className="field"><label className="label" htmlFor="new">New 6-digit PIN</label><input className="input" id="new" name="new_pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="new-password" required /></div>
        <p className="hint">Not all the same digit, not in a row and not a repeat.</p></ActionForm>}
      {!ro && s.pin_set && <p style={{ marginTop: 12 }}><Link href="/account/security/pin">Forgot your PIN?</Link></p>}
    </Section>
    <Section title="Recovery codes">
      <p className="muted">If you lose your Telegram account or your email, one recovery code signs you in; money actions then wait 48 hours. Keep the codes together with your account name: <strong className="mono">{s.code_name}</strong>. {s.recovery_left} codes left.</p>
      {!ro && <ActionForm action={recoveryCodesAction} submit={s.recovery_left ? 'Make new codes (the old ones stop working)' : 'Make my recovery codes'}>
        {s.pin_set && <div className="field"><label className="label" htmlFor="rcpin">PIN</label><input className="input" id="rcpin" name="pin" type="password" inputMode="numeric" maxLength={6} autoComplete="off" required /></div>}{n && !s.pin_set && <ProofField n={n} id="rc-proof" first />}</ActionForm>}
    </Section>
    <Section title="Low balance alert">
      {!ro && <ActionForm action={cardAct} submit="Save"><Hidden op="low_balance" /><div className="field"><label className="label" htmlFor="lb">Tell me when my balance is under (USD, 0 for off)</label><input className="input" id="lb" name="usd" inputMode="decimal" defaultValue={s.low_balance_usd} required /></div></ActionForm>}
    </Section>
    {n && <Section title="Passkeys">
      <p className="muted">Sign in with your finger, your face or your device PIN instead of a link. The passkey stays on your device.</p>
      {keys.length > 0 && <ul className="acc-list">{keys.map((k) => <li key={k.id} className="acc-row"><span><strong>{k.name}</strong><br /><span className="hint">Added {at(k.created_at)}{k.last_used_at ? `, last used ${at(k.last_used_at)}` : ''}</span></span></li>)}</ul>}
      <Fold title="Add a passkey for this device"><PasskeyAdd><ProofField n={n} id="pk-proof" /></PasskeyAdd></Fold>
      {keys.length > 0 && <Fold title="Remove a passkey"><PasskeyRemove keys={keys}><ProofField n={n} id="pkx-proof" /></PasskeyRemove></Fold>}
    </Section>}
    {s.more_emails.length > 0 && <Section title="Other addresses that sign you in">
      <p className="muted">They came with an account that was joined to this one. Whoever reads email at one of them can sign in here and use your balance, cards and points. Remove an address you no longer use.</p>
      <ul className="acc-list">{s.more_emails.map((e) => <li key={e.email} className="acc-row"><span style={{ minWidth: 0 }}><strong style={{ overflowWrap: 'anywhere' }}>{e.email}</strong><br /><span className="hint">If you remove it: {beforeRemove(e).replace(/^./, (x) => x.toLowerCase())}</span></span></li>)}</ul>
      {n && <Fold title="Remove an address"><ActionForm action={emailRemoveAction} submit="Remove this address" small>
        <div className="field"><label className="label" htmlFor="emx">Address</label><select className="input" id="emx" name="email" required>{s.more_emails.map((e) => <option key={e.email}>{e.email}</option>)}</select></div>
        <ProofField n={n} id="emx-proof" />
        <p className="hint">Its sign-in links stop at once, every other device is signed out, and money actions wait a day. We write to both addresses.</p></ActionForm></Fold>}
    </Section>}
    <Section title="Where you are signed in">
      <ul className="acc-list">{sess.map((x) => <li key={x.id} className="acc-row"><span><strong>{x.device}</strong>{x.current ? ' (this one)' : ''}<br /><span className="hint">{x.place ? `${x.place}. ` : ''}Signed in {at(x.created_at)}, last seen {at(x.last_seen_at)}</span></span>
        {!ro && !x.current && <ActionForm action={cardAct} submit="Sign out" className="inline" small><Hidden op="session_end" /><input type="hidden" name="id" value={x.id} /></ActionForm>}</li>)}</ul>
      {!ro && sess.length > 1 && <ActionForm action={cardAct} submit="Sign out everywhere else" className="inline" small><Hidden op="sessions_end" /></ActionForm>}
    </Section>
    <Section title="Card detail views">{s.reveals.length ? <ul>{s.reveals.map((r, i) => <li key={i}>{at(r.at)}: {r.ok ? 'shown' : 'wrong PIN'}</li>)}</ul> : <p className="muted">Nobody has viewed your card details.</p>}</Section>
    <Footer />
  </>);
}
