import { useState } from 'react';
import { Button, Field, Note, P } from '@almash/kit/native-app/ui';
import { acct } from '../../account-api';
import { at, future, type Security } from '../../account';
import { Hint, Page, PinField, Safety, Section, useRun } from './parts';

// Security: the spending PIN, recovery codes (shown once), low balance alert, sessions, and who viewed card details.
export function AccountSecurity() {
  return <Page title="Security" load={() => acct.security()}>{(s, reload) => <Body s={s} reload={reload} />}</Page>;
}
function Body({ s, reload }: { s: Security; reload: () => Promise<void> }) {
  const [oldPin, setOld] = useState('');
  const [newPin, setNew] = useState('');
  const [rcPin, setRcPin] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [low, setLow] = useState(String(s.low_balance_usd));
  const pin = useRun(async () => { setOld(''); setNew(''); await reload(); });
  const rc = useRun();
  const lb = useRun(reload);
  const ses = useRun(reload);
  return (
    <>
      <Hint>{`Last sign-in ${at(s.last_sign_in_at) || 'now'}. PiggyBank will never ask for your PIN, CVV or Telegram code, and support never messages you first.`}</Hint>
      {s.money_out_hold_until && future(s.money_out_hold_until) ? <Note kind="warn">{`Money actions wait until ${at(s.money_out_hold_until)} because you signed in with a recovery code.`}</Note> : null}
      <Section title="Spending PIN">
        <Hint>{`Your PIN is asked for to see card details, to unfreeze, to raise a limit and for money actions above $500. You type it only here, never in a chat.${future(s.pin_locked_until) ? ` It is locked until ${at(s.pin_locked_until)} after wrong tries.` : ''}`}</Hint>
        {s.pin_set ? <PinField value={oldPin} onChange={setOld} label="Current PIN" /> : null}
        <PinField value={newPin} onChange={setNew} label="New 6-digit PIN" />
        <Hint>Not all the same digit and not in a row.</Hint>
        <Button title={s.pin_set ? 'Change PIN' : 'Set PIN'} busy={pin.busy} onPress={() => pin.run(() => acct.act('pin_set', { ...(s.pin_set ? { pin: oldPin } : {}), new_pin: newPin }))} />
        {pin.note}
      </Section>
      <Section title="Recovery codes">
        <Hint>{`If you lose your Telegram account, one recovery code signs you in; money actions then wait 48 hours while you connect a new Telegram account. ${s.recovery_left} codes left.`}</Hint>
        {s.pin_set ? <PinField value={rcPin} onChange={setRcPin} /> : null}
        <Button title={s.recovery_left ? 'Make new codes (the old ones stop working)' : 'Make my recovery codes'} busy={rc.busy} onPress={() => rc.run(async () => { const r = await acct.recoveryCodes(rcPin); if (r.ok) { setCodes(r.data.codes); setRcPin(''); return { ok: true as const, data: { say: 'Your 10 recovery codes. Each works once. Save them somewhere safe now; they are not shown again.' } }; } return r; })} />
        {codes ? <P>{codes.join('   ')}</P> : null}
        {rc.note}
      </Section>
      <Section title="Low balance alert">
        <Field label="Tell me when my balance is under (USD, 0 for off)" value={low} onChangeText={setLow} keyboardType="decimal-pad" />
        <Button title="Save" busy={lb.busy} onPress={() => lb.run(() => acct.act('low_balance', { usd: low }))} />
        {lb.note}
      </Section>
      <Section title="Sessions">
        {s.sessions.map((x) => <P key={x.id}>{`Started ${at(x.created_at)}, last seen ${at(x.last_seen_at)}`}</P>)}
        {s.sessions.length > 1 ? <Button title="Sign out everywhere else" kind="quiet" busy={ses.busy} onPress={() => ses.run(() => acct.act('sessions_end'))} /> : null}
        {ses.note}
      </Section>
      <Section title="Card detail views">{s.reveals.length ? s.reveals.map((r, i) => <P key={i}>{`${at(r.at)}: ${r.ok ? 'shown' : 'wrong PIN'}`}</P>) : <Hint>Nobody has viewed your card details.</Hint>}</Section>
      <Safety />
    </>
  );
}
