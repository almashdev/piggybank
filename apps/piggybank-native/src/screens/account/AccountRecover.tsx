import { useState } from 'react';
import { Button, Field, H1, Note, P, Screen, success } from '../../ui/ui';
import { acct } from '../../account-api';
import { useAuth } from '../../auth';

// Lost your Telegram account? One of the 10 recovery codes signs you in. Money actions then wait 48 hours.
export function AccountRecover({ onBack }: { onBack: () => void }) {
  const { signedIn } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    if (!code.trim()) return setErr('Enter one of your recovery codes.');
    setBusy(true); setErr('');
    const r = await acct.recover(code);
    setBusy(false);
    if (r.ok) { setCode(''); success(); await signedIn(r.data.token); } else setErr(r.error);
  };
  return (
    <Screen>
      <H1>Sign in with a recovery code</H1>
      <P quiet>Use one of the 10 codes you saved. Money actions then wait 48 hours while you connect your new Telegram account.</P>
      <Field label="Recovery code" value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} placeholder="ab12c-34de5" maxLength={20} returnKeyType="go" onSubmitEditing={go} />
      <Button title="Sign in" onPress={go} busy={busy} />
      {err ? <Note kind="bad">{err}</Note> : null}
      <Button title="Other ways to sign in" kind="quiet" onPress={onBack} />
    </Screen>
  );
}
