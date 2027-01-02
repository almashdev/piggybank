import { stop } from '@almash/kit/time';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { Button, Card, Field, H2, Note, P, Row } from '../../ui/ui';
import { useTheme } from '../../ui/theme';
import { useNav } from '../../nav';
import { acct } from '../../account-api';
import { all, at, future, pinOk, type ProofNeed, type Security, type Sess } from '../../account';
import { beforeRemove, type MoreEmail, type MyMerge } from '../../merge';
import { Acts, useReadOnly } from '../../ui/readonly';
import { CopyButton, Hint, Page, PinField, Safety, Section, useProof, useRun } from './parts';

// Security: the spending PIN, recovery codes (shown once), low balance alert, sessions, and who viewed card details.
export function AccountSecurity() {
  return <Page title="Security" load={() => all(acct.security(), acct.sessions(), acct.settings())}>{([s, sessions, st], reload) => <Body s={s} sessions={sessions} need={st.proof} reload={reload} />}</Page>;
}
/** The ten codes, once. Screenshots are blocked while they show: a picture in the photo library is not a safe place. */
function Codes({ codes, done }: { codes: string[]; done: () => void }) {
  const { c } = useTheme();
  usePreventScreenCapture('recovery-codes');
  return <Card><View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>{codes.map((k) => <Text key={k} selectable style={{ minWidth: '50%', color: c.text, fontFamily: 'Courier', fontSize: 16 }}>{k}</Text>)}</View><CopyButton text={codes.join('\n')} title="Copy all codes" /><Button title="I saved them" onPress={done} /></Card>;
}
/** The person says that the second account is theirs: from both accounts, the second time with the code that the first one showed. */
function Merge({ m, need, reload }: { m: MyMerge; need: ProofNeed; reload: () => Promise<void> }) {
  const proof = useProof(need), run = useRun(), no = useRun(reload);
  const { c } = useTheme();
  const [typed, setTyped] = useState('');
  const [code, setCode] = useState<string | null>(null), mine = m.mine || code !== null; // once the code is here this side is confirmed, also before a reload
  const refuse = <><Button title="No, it is not mine" kind="quiet" busy={no.busy} confirm={{ title: 'Not your account?', body: 'Nothing is joined, and our team looks into it.', yes: 'It is not mine' }} onPress={() => no.run(() => acct.settingsAct({ action: 'merge_no', id: m.id }))} />{no.note}</>;
  if (m.mine && m.theirs) return <Card><H2>Both accounts are confirmed</H2><P>{`Our team joins this account with ${m.other} now. You get an email when it is done. Until then you can still stop it.`}</P>{refuse}</Card>;
  return <Card><H2>{`Is ${m.other} your account too?`}</H2>
    <P>{`Our team was asked to join it with this one. ${m.stays ? 'This account stays, and the other one goes into it.' : 'This account goes into the other one, and then it no longer exists by itself.'} Cards, balance, points and history come together.`}</P>
    <P>{`After that, whoever signs in to ${m.other} can use the balance, cards and points of this account too.`}</P>
    <Hint>{`${m.theirs ? `You confirmed ${m.other}. Type the code it showed you.` : mine ? `You confirmed this account. Now sign in to ${m.other}, open Security there and type the code. Lost it? Make a new one here.` : 'Confirm it here first. You get a code to type in the other account.'} You have until ${stop(at(m.until))}`}</Hint>
    {m.theirs ? <Field label="The 6-digit code from the other account" value={typed} onChangeText={setTyped} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={7} /> : null}
    {proof.field}
    <Button title={m.theirs ? 'Confirm with the code' : mine ? 'Show me a new code' : 'Yes, both are mine'} busy={run.busy} disabled={!proof.ready || (m.theirs && typed.replace(/\D/g, '').length !== 6)} onPress={() => run.run(async () => {
      const r = await acct.settingsAct({ action: 'merge', id: m.id, code: typed, ...proof.send }); proof.clear();
      if (r.ok) { if (r.data.code) setCode(r.data.code); else void reload(); }
      return r; })} />
    {run.note}
    {code ? <><Text selectable style={{ fontSize: 28, letterSpacing: 4, color: c.text, fontFamily: 'Courier' }}>{code}</Text><CopyButton text={code} title="Copy the code" /></> : null}
    {refuse}
  </Card>;
}
/** The addresses that came with a joined account: each can be removed. */
function MoreEmails({ emails, need, reload }: { emails: MoreEmail[]; need: ProofNeed; reload: () => Promise<void> }) {
  const ro = useReadOnly(), proof = useProof(ro ? null : need), run = useRun(reload);
  return <Section title="Other addresses that sign you in">
    <Hint>They came with an account that was joined to this one. Whoever reads email at one of them can sign in here and use your balance, cards and points. Remove an address you no longer use.</Hint>
    {ro ? null : proof.field}
    {emails.map((e) => <Card key={e.email}><H2>{e.email}</H2><Hint>{`If you remove it: ${beforeRemove(e).replace(/^./, (x) => x.toLowerCase())}`}</Hint>{ro ? null : <Button title="Remove this address" kind="quiet" busy={run.busy} disabled={!proof.ready} confirm={{ title: 'Remove this address?', body: `${beforeRemove(e)} Sign-in links for ${e.email} stop at once, every other device is signed out, and money actions wait a day. We write to both addresses.`, yes: 'Remove' }} onPress={() => run.run(() => acct.settingsAct({ action: 'email_remove', email: e.email, ...proof.send }).finally(proof.clear))} />}</Card>)}
    {run.note}
  </Section>;
}
function Body({ s, sessions, need, reload }: { s: Security; sessions: Sess[]; need: ProofNeed; reload: () => Promise<void> }) {
  const ro = useReadOnly();
  const nav = useNav();
  // the first PIN and the first recovery codes ask for the password where there is one; with a PIN they ask for the PIN
  const first = s.pin_set ? null : need === 'password' ? need : null;
  const proof = useProof(first), rcProof = useProof(s.pin_set ? 'pin' : first);
  const [oldPin, setOld] = useState('');
  const [newPin, setNew] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [low, setLow] = useState(String(s.low_balance_usd));
  const pin = useRun(async () => { setOld(''); setNew(''); await reload(); });
  const rc = useRun();
  const lb = useRun(reload);
  const ses = useRun(reload);
  const mail = useRun(reload);
  return (
    <>
      <Hint>{`Last sign-in ${at(s.last_sign_in_at) || 'now'}. PiggyBank will never ask for your PIN, CVV or Telegram code, and support never messages you first.`}</Hint>
      {s.money_out_hold_until && future(s.money_out_hold_until) ? <Note kind="warn">{`Money actions wait until ${at(s.money_out_hold_until)} to keep your money safe after a change of how you sign in.`}</Note> : null}
      {s.merge && need && !ro ? <Merge m={s.merge} need={need} reload={reload} /> : null}
      {s.email_change ? <Card><H2>{`Your email address changes on ${at(s.email_change.at)}`}</H2><P>{`To ${s.email_change.to}. Money actions wait until then.`}</P><Button title="Keep my old address" busy={mail.busy} onPress={() => mail.run(() => acct.act('email_change_cancel'))} />{mail.note}</Card> : null}
      <Section title="Spending PIN">
        <Hint>{`Your PIN is asked for to see card details, to unfreeze, to raise a limit and for money actions above $500. You type it only here, never in a chat.${future(s.pin_locked_until) ? ` It is locked until ${at(s.pin_locked_until)} after wrong tries.` : ''}`}</Hint>
        {s.pin_set ? <PinField value={oldPin} onChange={setOld} label="Current PIN" /> : proof.field}
        <PinField value={newPin} onChange={setNew} label="New 6-digit PIN" />
        <Acts><Hint>Not all the same digit, not in a row and not a repeat.</Hint></Acts>
        <Button title={s.pin_set ? 'Change PIN' : 'Set PIN'} busy={pin.busy} disabled={!pinOk(newPin) || (s.pin_set && !pinOk(oldPin)) || !proof.ready} onPress={() => pin.run(() => acct.act('pin_set', { ...(s.pin_set ? { pin: oldPin } : proof.send), new_pin: newPin }).finally(() => { setOld(''); setNew(''); proof.clear(); }))} />
        {pin.note}
        {s.pin_set ? <Acts><Button title="Forgot your PIN?" kind="quiet" onPress={() => nav.push('AccountPinReset')} /></Acts> : null}
      </Section>
      <Section title="Recovery codes">
        <Hint>{`If you lose your Telegram account or your email, one recovery code signs you in; money actions then wait 48 hours. Keep the codes together with your account name: ${s.code_name}. ${s.recovery_left} codes left.`}</Hint>
        {rcProof.field}
        <Button title={s.recovery_left ? 'Make new codes (the old ones stop working)' : 'Make my recovery codes'} busy={rc.busy} disabled={!rcProof.ready} onPress={() => rc.run(async () => { const r = await acct.recoveryCodes(rcProof.send); rcProof.clear(); if (r.ok) { setCodes(r.data.codes); return { ok: true as const, data: { say: `Your 10 recovery codes for the account ${r.data.name || s.code_name}. Each works once. Save them with that name somewhere safe now; they are not shown again.` } }; } return r; })} />
        {rc.note}
        {codes ? <Codes codes={codes} done={() => setCodes(null)} /> : null}
      </Section>
      <Section title="Low balance alert">
        {ro ? <Hint>{s.low_balance_usd > 0 ? `An alert comes when the balance is under $${s.low_balance_usd}.` : 'It is off.'}</Hint> : null}
        <Field label="Tell me when my balance is under (USD, 0 for off)" value={low} onChangeText={setLow} keyboardType="decimal-pad" />
        <Button title="Save" busy={lb.busy} onPress={() => lb.run(() => acct.act('low_balance', { usd: low }))} />
        {lb.note}
      </Section>
      <Acts><Section title="Passkeys"><Hint>Add or remove a passkey on the website: open piggybank.cards, then Security in your account.</Hint></Section></Acts>
      {s.more_emails?.length ? <MoreEmails emails={s.more_emails} need={need} reload={reload} /> : null}
      <Section title="Where you are signed in">
        {sessions.map((x) => <Card key={x.id}><H2>{x.current ? `${x.device} (this phone)` : x.device}</H2><Hint>{`${x.place ? `${x.place}. ` : ''}Signed in ${at(x.created_at)}, last seen ${at(x.last_seen_at)}`}</Hint>
          {x.current ? null : <Button title="Sign out" kind="quiet" busy={ses.busy} onPress={() => ses.run(() => acct.act('session_end', { id: x.id }))} />}</Card>)}
        {sessions.length > 1 ? <Button title="Sign out everywhere else" kind="quiet" busy={ses.busy} confirm={{ title: 'Sign out everywhere else?', body: 'Every other phone and browser has to sign in again.', yes: 'Sign out' }} onPress={() => ses.run(() => acct.act('sessions_end'))} /> : null}
        {ses.note}
      </Section>
      <Section title="Card detail views">{s.reveals.length ? s.reveals.map((r, i) => <Row key={i} title={r.ok ? 'Shown' : 'Wrong PIN'} trailing={at(r.at)} />) : <Hint>Nobody has viewed your card details.</Hint>}</Section>
      <Safety />
    </>
  );
}
