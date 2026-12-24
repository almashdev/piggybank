import { useState } from 'react';
import { Button, Field, H1, Note, P, Screen } from '../../ui/ui';
import { investorApi } from '../../admin-api';
import { investorToken, partnerLink } from '../../admin-form';
import { useNav } from '../../nav';
import { investorSignedIn } from './state';

// Investor sign-in: no password. Each sign-in is a one-time link sent to the address on the invitation; the link opens the app
// (or paste it here). The same answer comes back for any address, so nobody learns who is an investor.
export function InvestorSignIn() {
  const [email, setEmail] = useState(''), [link, setLink] = useState('');
  const [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [err, setErr] = useState<string | null>(null);
  const use = async (v: string) => {
    const t = investorToken(v);
    if (!t) return setErr('That sign-in link is not right. Paste the whole link from the email.');
    setBusy(true); setErr(null);
    const r = await investorApi.post<{ token: string }>('/investor/use-link', { link: v });
    setBusy(false);
    if (r.ok) await investorSignedIn(r.data.token); else setErr(r.error);
  };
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
    </Screen>
  );
}

/** A referral partner opens their numbers with the private link they were given: opened on this phone, or pasted here. */
export function PartnerDoor() {
  const { push } = useNav();
  const [partner, setPartner] = useState(''), [err, setErr] = useState('');
  const open = () => { const l = partnerLink(partner); if (l) { setErr(''); push('PartnersItemItem', { code: l.code, secret: l.key }); } else setErr('That partner link is not right. Paste the whole link.'); };
  return (
    <Screen>
      <P quiet>Referral partners open their numbers with the private link they were given. Open the link on this phone, or paste it here.</P>
      <Field label="Your partner page link" value={partner} onChangeText={setPartner} autoCapitalize="none" autoCorrect={false} returnKeyType="go" onSubmitEditing={open} />
      <Button title="Open my partner page" onPress={open} />
      {err ? <Note kind="bad">{err}</Note> : null}
    </Screen>
  );
}
