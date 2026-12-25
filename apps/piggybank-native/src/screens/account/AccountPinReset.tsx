import { useState } from 'react';
import { Button, Card, Field, H1, H2, P, Screen } from '../../ui/ui';
import { acct } from '../../account-api';
import { useLoad } from '../../load';
import { useNav } from '../../nav';
import { pinOk } from '../../account';
import { PinField, useRun } from './parts';

// A forgotten PIN: a link to the account's email, which opens this screen with its one-time code (t), or one recovery code. Both only
// while signed in, and money actions wait afterwards.
export function AccountPinReset({ t }: { t?: string }) {
  const nav = useNav();
  const me = useLoad(() => acct.settings());
  const mail = useRun();
  return (
    <Screen>
      <H1>Reset your PIN</H1>
      <P quiet>After a reset, money actions wait 24 hours or more and your other browsers are signed out. That keeps your money safe if somebody else has your phone.</P>
      {t ? <Card><H2>Choose a new PIN</H2><NewPin token={t} /></Card> : <>
        {me.data?.email ? <Card><H2>By email</H2><P quiet>{`We send a link to ${me.data.email}. Open it on this phone.`}</P><Button title="Email me a link" busy={mail.busy} onPress={() => mail.run(() => acct.pinResetStart())} />{mail.note}</Card> : null}
        <Card><H2>With a recovery code</H2><NewPin /></Card></>}
      <Button title="Back to Security" kind="quiet" onPress={() => nav.push('AccountSecurity')} />
    </Screen>
  );
}
function NewPin({ token }: { token?: string }) {
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const { busy, run, note } = useRun(() => { setCode(''); });
  const go = () => run(async () => {
    if (pin !== again) return { ok: false as const, code: 'bad_request' as const, error: 'The two PINs are not the same.' };
    const r = await acct.pinResetFinish({ ...(token ? { token } : { code: code.trim() }), new_pin: pin });
    setPin(''); setAgain('');
    return r;
  });
  return <>
    {token ? null : <Field label="Recovery code" value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} autoComplete="off" placeholder="ab12c-34de5-67f89-0ab12" maxLength={40} />}
    <PinField label="New 6-digit PIN" value={pin} onChange={setPin} />
    <PinField label="The same PIN again" value={again} onChange={setAgain} />
    <Button title="Set the new PIN" busy={busy} disabled={!pinOk(pin) || !pinOk(again) || (!token && !code.trim())} onPress={go} />
    {note}</>;
}
