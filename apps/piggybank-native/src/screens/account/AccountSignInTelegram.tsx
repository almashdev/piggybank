import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { Button, Card, H1, Note, P, Screen, Skeleton, success } from '@almash/kit/native-app/ui';
import { acct } from '../../account-api';
import { setToken } from '../../session';
import { Hint } from './parts';
import { useTheme } from '@almash/kit/native-app/theme';
import { Text } from 'react-native';

// Sign in through the bot: open the bot, press Start, send it the code shown here, then continue. The code is tied to this
// phone (the secret never leaves the app), so a link somebody else sent you cannot sign them in to your account.
export function AccountSignInTelegram({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const { c } = useTheme();
  const [st, setSt] = useState<{ url: string; code: string; secret: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { acct.tgStart().then((r) => { if (r.ok) setSt(r.data); else setErr(r.error); }); }, []);
  const go = async () => {
    if (!st) return;
    setBusy(true); setErr('');
    const r = await acct.tgFinish(st.secret);
    setBusy(false);
    if (r.ok) { await setToken(r.data.token); success(); onDone(); } else setErr(r.error);
  };
  return (
    <Screen>
      <H1>Sign in with Telegram</H1>
      {!st && !err ? <Skeleton lines={3} /> : null}
      {st ? <Card>
        <P>1. Open the bot and press Start.</P>
        <Button title="Open the bot" onPress={() => Linking.openURL(st.url)} />
        <P>2. Send the bot this code:</P>
        <Text selectable style={{ color: c.text, fontSize: 28, letterSpacing: 4, fontWeight: '700' }}>{st.code}</Text>
        <P>3. Come back here and continue.</P>
        <Button title="Continue" onPress={go} busy={busy} />
        <Hint>Only send this code if you opened this screen yourself just now. It works for 10 minutes.</Hint>
      </Card> : null}
      {err ? <Note kind="bad">{err}</Note> : null}
      <Button title="Use the email link instead" kind="quiet" onPress={onBack} />
    </Screen>
  );
}
