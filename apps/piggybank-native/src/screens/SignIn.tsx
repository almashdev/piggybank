import { useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { Button, Field, H1, Note, P, Screen, success } from '../ui/ui';
import { api } from '../session';
import { acct } from '../account-api';
import { linkCheck } from '../pow';
import { useAuth } from '../auth';
import { telegramSignIn } from '../flags';
import { AccountRecover } from './account/AccountRecover';
import { AccountSignInTelegram } from './account/AccountSignInTelegram';

// Sign-in is the emailed link, like the site: ask for the link, open it on this phone (App.tsx takes it from there), done. No
// password to remember or lose. The link works once, for 20 minutes.
export function SignIn() {
  const { signedIn } = useAuth();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'link' | 'telegram' | 'recover'>('link');
  const [opt, setOpt] = useState({ open: true, password: false, telegram: false });
  const [pw, setPw] = useState('');
  const [usePw, setUsePw] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  useEffect(() => { let on = true; acct.authOptions().then((r) => { if (on && r.ok) setOpt(r.data); }); return () => { on = false; }; }, []);
  // the bot check is worked out while the person types, so the button answers at once
  const check = useRef<ReturnType<typeof linkCheck> | null>(null);
  useEffect(() => { const k = check.current = linkCheck(() => api.challenge()); return () => k.stop(); }, []);
  const good = () => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const withPassword = async () => {
    if (!good() || !pw) return setMsg({ kind: 'bad', text: 'Enter your email address and your password.' });
    setBusy(true); setMsg(null);
    const r = await acct.passwordSignIn(email.trim(), pw);
    setBusy(false); setPw('');
    if (r.ok) { success(); await signedIn(r.data.token); } else setMsg({ kind: 'bad', text: r.error });
  };
  const send = async () => {
    if (!good()) return setMsg({ kind: 'bad', text: 'Enter your email address.' });
    setBusy(true); setMsg(null);
    const r = await api.sendLink(email.trim(), await check.current?.take());
    setBusy(false);
    setMsg(r.ok ? { kind: 'ok', text: 'If that address can sign in, a link is on its way. Open it on this phone. It works once, for 20 minutes.' } : { kind: 'bad', text: r.error });
  };
  if (view === 'telegram') return <AccountSignInTelegram onBack={() => setView('link')} />;
  if (view === 'recover') return <AccountRecover onBack={() => setView('link')} />;
  if (!opt.open) return <Screen><H1>Your card is in Telegram</H1><P quiet>Everything about your card is in the Telegram bot: your balance, freeze, top up and support.</P><Button title="Open Telegram" onPress={() => Linking.openURL('https://piggybank.cards/go/telegram')} /></Screen>;
  return (
    <Screen>
      <H1>Welcome to PiggyBank</H1>
      <P quiet>Sign in with the link we email you. No password to remember.</P>
      <Field label="Email" value={email} onFocus={() => { void check.current?.warm(); }} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="username" returnKeyType="send" onSubmitEditing={usePw ? undefined : send} />
      {usePw ? <>
        <Field label="Password" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={withPassword} />
        <Button title="Sign in" onPress={withPassword} busy={busy} />
        <P quiet>Only if you set a password in Settings. The email link always works.</P></>
        : <Button title="Email me a sign-in link" onPress={send} busy={busy} />}
      {msg ? <Note kind={msg.kind}>{msg.text}</Note> : null}
      {opt.password ? <Button title={usePw ? 'Use the email link instead' : 'Sign in with a password instead'} kind="quiet" onPress={() => { setUsePw(!usePw); setPw(''); setMsg(null); }} /> : null}
      {opt.telegram && telegramSignIn ? <Button title="Sign in with Telegram" kind="quiet" onPress={() => setView('telegram')} /> : null}
      <Button title="Use a recovery code" kind="quiet" onPress={() => setView('recover')} />
    </Screen>
  );
}
