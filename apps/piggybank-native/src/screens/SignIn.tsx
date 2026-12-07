import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { Button, Field, H1, Note, P, Screen, success } from '@almash/kit/native-app/ui';
import { api, setToken } from '../session';
import { acct } from '../account-api';
import { AccountRecover } from './account/AccountRecover';
import { AccountSignInTelegram } from './account/AccountSignInTelegram';
import { linkToken } from '../api';

// Sign-in is the emailed link, like the site: ask for the link, open it on this phone (it opens the app), done. No password
// to remember or lose. The link works once, for 20 minutes. Telegram stays the way to reach a person.
export function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'link' | 'telegram' | 'recover'>('link');
  const [opt, setOpt] = useState({ open: true, password: false, telegram: false });
  const [pw, setPw] = useState('');
  const [usePw, setUsePw] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const finish = async (url: string | null) => {
    const t = url ? linkToken(url) : null;
    if (!t) return;
    setBusy(true);
    const r = await api.exchange(t);
    setBusy(false);
    if (r.ok) { await setToken(r.data.token); success(); onDone(); } else setMsg({ kind: 'bad', text: r.error });
  };
  useEffect(() => {
    Linking.getInitialURL().then(finish).catch(() => {});
    const s = Linking.addEventListener('url', (e) => { finish(e.url); });
    return () => s.remove();
  }, []);
  useEffect(() => { acct.authOptions().then((r) => { if (r.ok) setOpt(r.data); }); }, []);
  const withPassword = async () => {
    setBusy(true);
    const r = await acct.passwordSignIn(email.trim(), pw);
    setBusy(false);
    if (r.ok) { await setToken(r.data.token); success(); onDone(); } else setMsg({ kind: 'bad', text: r.error });
  };
  const send = async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setMsg({ kind: 'bad', text: 'Enter your email address.' });
    setBusy(true);
    const r = await api.sendLink(email.trim());
    setBusy(false);
    setMsg(r.ok ? { kind: 'ok', text: 'If that address can sign in, a link is on its way. Open it on this phone. It works once, for 20 minutes.' } : { kind: 'bad', text: r.error });
  };
  if (view === 'telegram') return <AccountSignInTelegram onDone={onDone} onBack={() => setView('link')} />;
  if (view === 'recover') return <AccountRecover onDone={onDone} onBack={() => setView('link')} />;
  if (!opt.open) return <Screen><H1>The cardholder portal opens soon</H1><P quiet>Until then, everything about your card is in the Telegram bot.</P><Button title="Open Telegram" onPress={() => Linking.openURL('https://piggybank.cards/go/telegram')} /></Screen>;
  return (
    <Screen>
      <H1>PiggyBank</H1>
      <P quiet>Sign in with the link we email you.</P>
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" returnKeyType="send" onSubmitEditing={send} />
      <Button title="Email me a sign-in link" onPress={send} busy={busy} />
      {opt.password ? <Button title={usePw ? 'Hide the password sign-in' : 'Sign in with a password instead'} kind="quiet" onPress={() => setUsePw(!usePw)} /> : null}
      {usePw ? <>
        <P quiet>Only if you set one in Settings. The email link always works.</P>
        <Field label="Password" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={withPassword} />
        <Button title="Sign in" onPress={withPassword} busy={busy} /></> : null}
      {opt.telegram ? <Button title="Sign in with Telegram" kind="quiet" onPress={() => setView('telegram')} /> : null}
      <Button title="Lost your Telegram account? Use a recovery code" kind="quiet" onPress={() => setView('recover')} />
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}
    </Screen>
  );
}
