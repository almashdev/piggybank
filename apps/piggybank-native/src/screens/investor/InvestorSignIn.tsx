import { useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { Button, Field, H1, Note, P, Screen } from '@almash/kit/native-app/ui';
import { investorApi } from '../../admin-api';
import { investorToken, partnerLink } from '../../admin-form';
import { useNav } from '../../nav';
import { investorSignedIn } from './state';

// Investor sign-in: no password. Each sign-in is a one-time link sent to the address on the invitation; the link opens the app
// (or paste it here). The same answer comes back for any address, so nobody learns who is an investor.
export function InvestorSignIn() {
  const { push } = useNav();
  const [email, setEmail] = useState(''), [link, setLink] = useState(''), [partner, setPartner] = useState('');
  const [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [err, setErr] = useState<string | null>(null);
  const use = async (v: string) => {
    const t = investorToken(v);
    if (!t) return setErr('That sign-in link is not right. Paste the whole link from the email.');
    setBusy(true); setErr(null);
    const r = await investorApi.post<{ token: string }>('/investor/use-link', { link: v });
    setBusy(false);
    if (r.ok) await investorSignedIn(r.data.token); else setErr(r.error);
  };
  useEffect(() => {
    const onUrl = (url: string | null) => { if (url && /\/investor\/in\//.test(url)) use(url); };
    Linking.getInitialURL().then(onUrl).catch(() => {});
    const s = Linking.addEventListener('url', (e) => onUrl(e.url));
    return () => s.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ask = async () => {
    if (!/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(email.trim())) return setErr('Enter the email address your invitation went to.');
    setBusy(true); setErr(null);
    const r = await investorApi.post('/investor/sign-in', { email: email.trim() });
    setBusy(false);
    if (r.ok) setSent(true); else setErr(r.error);
  };
  return (
    <Screen>
      <H1>PiggyBank investor portal</H1>
      {sent ? <Note kind="ok">If that address belongs to an investor, a sign-in link is on its way. It works once, for 30 minutes.</Note> : null}
      {err ? <Note kind="bad">{err}</Note> : null}
      <Field label="Email address" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} />
      <Button title="Email me a sign-in link" busy={busy} onPress={ask} />
      <P quiet>No password: each sign-in is a one-time link sent to the address on your invitation. Open the link on this phone and it signs you in here.</P>
      <Field label="Or paste the link from the email" value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} />
      <Button title="Sign in with the link" kind="quiet" busy={busy} onPress={() => use(link)} />
      <H1>Partner page</H1>
      <P quiet>Referral partners open their numbers with the private link they were given.</P>
      <Field label="Your partner page link" value={partner} onChangeText={setPartner} autoCapitalize="none" autoCorrect={false} />
      <Button title="Open my partner page" kind="quiet" onPress={() => { const l = partnerLink(partner); if (l) push('PartnersItemItem', { code: l.code, secret: l.key }); else setErr('That partner link is not right. Paste the whole link.'); }} />
    </Screen>
  );
}
