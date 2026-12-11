import { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { Button, Field, H1, Note, P, Screen, success } from '@almash/kit/native-app/ui';
import { space, type, useTheme } from '@almash/kit/native-app/theme';
import { Qr } from './account/parts';
import { door, setStaffToken, type StaffMe } from '../session';

// Team sign-in, the site's two steps: email and password, then the code from the authenticator app (or a recovery code).
// A first sign-in sets up the authenticator and shows the recovery codes once. The token stays in the Keychain or Keystore.
type Step = 'password' | 'code' | 'enrol' | 'confirm' | 'codes';
export function StaffSignIn({ onDone }: { onDone: (me: StaffMe) => void }) {
  const { c } = useTheme();
  const [step, setStep] = useState<Step>('password');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [code, setCode] = useState('');
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(''); await fn(); setBusy(false); };
  const finish = async () => { const m = await door.me(); if (m.ok) { success(); onDone(m.data); } else setErr(m.error); };

  const signIn = () => run(async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) || !password) return setErr('Enter your email and password.');
    const r = await door.signIn(email.trim(), password);
    if (!r.ok) return setErr(r.error);
    await setStaffToken(r.data.token);
    setPassword(''); setCode('');
    if (r.data.me?.aal === 'aal2') return finish();
    setStep(r.data.me?.enrolled ? 'code' : 'enrol');
  });
  const verify = () => run(async () => {
    const r = await door.secondFactor(code.trim());
    if (!r.ok) { if (r.code === 'auth') { await setStaffToken(null); setStep('password'); } return setErr(r.error); }
    await finish();
  });
  const start = () => run(async () => { const r = await door.enrolStart(); if (!r.ok) return setErr(r.error); setSetup(r.data); setStep('confirm'); });
  const confirm = () => run(async () => { const r = await door.enrolConfirm(code.trim()); if (!r.ok) return setErr(r.error); setCodes(r.data.codes); setCode(''); setStep('codes'); });
  const cancel = async () => { await door.signOut().catch(() => null); await setStaffToken(null); setStep('password'); setErr(''); setCode(''); };

  return (
    <Screen>
      <H1>{step === 'password' ? 'PiggyBank team' : step === 'code' ? 'Second step' : 'Set up your authenticator'}</H1>
      {step === 'password' ? <>
        <P quiet>Team sign-in. Customers sign in on the My card tab.</P>
        <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="username" textContentType="username" />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={signIn} />
        <Button title="Continue" busy={busy} onPress={signIn} />
      </> : null}
      {step === 'code' ? <>
        <P quiet>{email}</P>
        <Field label="Code from your authenticator app" value={code} onChangeText={setCode} keyboardType="numbers-and-punctuation" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={11} autoFocus returnKeyType="go" onSubmitEditing={verify} />
        <P quiet>Lost your phone? Enter one of your recovery codes instead. The super admin can reset your authenticator.</P>
        <Button title="Confirm" busy={busy} onPress={verify} />
      </> : null}
      {step === 'enrol' ? <>
        <P>Team sign-in always needs a second step. Install an authenticator app (Google Authenticator, 1Password, Authy, Microsoft Authenticator) on your phone, then continue.</P>
        <Button title="Set up my authenticator" busy={busy} onPress={start} />
      </> : null}
      {step === 'confirm' && setup ? <>
        <P>Scan this code with your authenticator app, open it with the button, or type the key into the app.</P>
        <Qr text={setup.uri} label="QR code to set up your authenticator app" />
        <Button title="Open in my authenticator app" kind="accent" onPress={() => { Linking.openURL(setup.uri).catch(() => setErr('No authenticator app opened. Type the key into one.')); }} />
        <Text selectable style={{ color: c.text, fontSize: type.h3, fontFamily: 'Courier', letterSpacing: 1 }}>{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</Text>
        <Field label="The 6-digit code the app shows" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} />
        <Button title="Confirm" busy={busy} onPress={confirm} />
      </> : null}
      {step === 'codes' ? <>
        <Note kind="ok">Your authenticator is set up.</Note>
        <P>Save these recovery codes somewhere safe. Each works once if you lose your phone. They are not shown again.</P>
        <View style={{ gap: space.xs }}>{codes.map((k) => <Text key={k} selectable style={{ color: c.text, fontFamily: 'Courier', fontSize: type.body }}>{k}</Text>)}</View>
        <Button title="I saved them, continue" onPress={finish} />
      </> : null}
      {err ? <Note kind="bad">{err}</Note> : null}
      {step !== 'password' && step !== 'codes' ? <Button title="Start again" kind="quiet" onPress={cancel} /> : null}
    </Screen>
  );
}
