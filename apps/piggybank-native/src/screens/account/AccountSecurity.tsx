import { useState } from 'react';
import { Text, View } from 'react-native';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { Button, Card, Field, Note, Row } from '../../ui/ui';
import { useTheme } from '../../ui/theme';
import { acct } from '../../account-api';
import { at, future, pinOk, type Security } from '../../account';
import { CopyButton, Hint, Page, PinField, Safety, Section, useRun } from './parts';

// Security: the spending PIN, recovery codes (shown once), low balance alert, sessions, and who viewed card details.
export function AccountSecurity() {
  return <Page title="Security" load={() => acct.security()}>{(s, reload) => <Body s={s} reload={reload} />}</Page>;
}
/** The ten codes, once. Screenshots are blocked while they show: a picture in the photo library is not a safe place. */
function Codes({ codes, done }: { codes: string[]; done: () => void }) {
  const { c } = useTheme();
  usePreventScreenCapture('recovery-codes');
  return <Card><View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>{codes.map((k) => <Text key={k} selectable style={{ minWidth: '50%', color: c.text, fontFamily: 'Courier', fontSize: 16 }}>{k}</Text>)}</View><CopyButton text={codes.join('\n')} title="Copy all codes" /><Button title="I saved them" onPress={done} /></Card>;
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
        <Button title={s.pin_set ? 'Change PIN' : 'Set PIN'} busy={pin.busy} disabled={!pinOk(newPin) || (s.pin_set && !pinOk(oldPin))} onPress={() => pin.run(() => acct.act('pin_set', { ...(s.pin_set ? { pin: oldPin } : {}), new_pin: newPin }).finally(() => { setOld(''); setNew(''); }))} />
        {pin.note}
      </Section>
      <Section title="Recovery codes">
        <Hint>{`If you lose your Telegram account, one recovery code signs you in; money actions then wait 48 hours while you connect a new Telegram account. ${s.recovery_left} codes left.`}</Hint>
        {s.pin_set ? <PinField value={rcPin} onChange={setRcPin} /> : null}
        <Button title={s.recovery_left ? 'Make new codes (the old ones stop working)' : 'Make my recovery codes'} busy={rc.busy} onPress={() => rc.run(async () => { const r = await acct.recoveryCodes(rcPin); setRcPin(''); if (r.ok) { setCodes(r.data.codes); return { ok: true as const, data: { say: 'Your 10 recovery codes. Each works once. Save them somewhere safe now; they are not shown again.' } }; } return r; })} />
        {rc.note}
        {codes ? <Codes codes={codes} done={() => setCodes(null)} /> : null}
      </Section>
      <Section title="Low balance alert">
        <Field label="Tell me when my balance is under (USD, 0 for off)" value={low} onChangeText={setLow} keyboardType="decimal-pad" />
        <Button title="Save" busy={lb.busy} onPress={() => lb.run(() => acct.act('low_balance', { usd: low }))} />
        {lb.note}
      </Section>
      <Section title="Sessions">
        {s.sessions.map((x) => <Row key={x.id} title={`Last seen ${at(x.last_seen_at)}`} detail={`Started ${at(x.created_at)}`} />)}
        {s.sessions.length > 1 ? <Button title="Sign out everywhere else" kind="quiet" busy={ses.busy} confirm={{ title: 'Sign out everywhere else?', body: 'Every other phone and browser has to sign in again.', yes: 'Sign out' }} onPress={() => ses.run(() => acct.act('sessions_end'))} /> : null}
        {ses.note}
      </Section>
      <Section title="Card detail views">{s.reveals.length ? s.reveals.map((r, i) => <Row key={i} title={r.ok ? 'Shown' : 'Wrong PIN'} trailing={at(r.at)} />) : <Hint>Nobody has viewed your card details.</Hint>}</Section>
      <Safety />
    </>
  );
}
