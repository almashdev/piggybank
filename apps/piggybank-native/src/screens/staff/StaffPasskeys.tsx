import { stop } from '@almash/kit/time';
import { useState } from 'react';
import { Button, Field, P, Said, success } from '../../ui/ui';
import { door } from '../../session';
import { when } from '../../staff';
import { siteBase, staffApi, type Passkey } from './api';
import { openLink } from './links';
import { Head, Page, Section } from './kit';

type D = { keys: Passkey[]; fresh: boolean };

// The passkeys of the person who is signed in. A key goes only within ten minutes of a second step; the database checks that.
export function StaffPasskeys() {
  return <Page<D> load={() => staffApi.passkeys()}>{(d, reload) => <Keys d={d} reload={reload} />}</Page>;
}
function Keys({ d, reload }: { d: D; reload: () => void }) {
  const [busy, setBusy] = useState(''), [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [code, setCode] = useState('');
  const run = async (what: string, call: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) => {
    setBusy(what); setSaid(null);
    const r = await call();
    setBusy(''); setSaid(r.ok ? { ok: true, text: done } : { ok: false, text: r.error });
    if (r.ok) success();
    reload();   // after a refusal too: the second step may be too long ago by now
  };
  const confirm = () => (code.trim() ? run('code', async () => { const r = await door.secondFactor(code.trim()); setCode(''); return r; }, 'Confirmed. You can remove a passkey for the next 10 minutes.') : setSaid({ ok: false, text: 'Enter the code first.' }));
  return (<>
    <Head title="My passkeys" purpose="After your password, your finger, face or device PIN can stand in for the code of your authenticator app." />
    {d.keys.length && !d.fresh ? <Section title="Confirm it is you" hint="To remove a passkey, confirm your second step again.">
      <Field label="Code from your authenticator app, or a recovery code" value={code} onChangeText={setCode} keyboardType="numbers-and-punctuation" autoCapitalize="none" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={11} returnKeyType="go" onSubmitEditing={confirm} />
      <Button title="Confirm it is me" busy={busy === 'code'} onPress={confirm} /></Section> : null}
    {said ? <Said ok={said.ok}>{said.text}</Said> : null}
    {d.keys.length ? d.keys.map((k) => <Section key={k.id} title={k.name} hint={`Added ${stop(when(k.created_at))} Last used: ${when(k.last_used_at) || 'not yet'}.`}>
      {d.fresh ? <Button title="Remove" kind="quiet" busy={busy === k.id} confirm={{ title: 'Remove this passkey?', body: `${k.name} can no longer stand in for your code.`, yes: 'Remove' }} onPress={() => run(k.id, () => staffApi.passkeyRemove(k.id), 'Passkey removed.')} /> : null}</Section>) : <P quiet>No passkeys yet.</P>}
    <Section title="Add a passkey" hint="You add a passkey on the website, in the browser of the device that will hold it."><Button title="Open the website" kind="quiet" onPress={() => openLink(`${siteBase}/staff/passkeys`)} /></Section>
    <P quiet>Keep your authenticator app and your recovery codes: they still work when a device is lost.</P>
  </>);
}
