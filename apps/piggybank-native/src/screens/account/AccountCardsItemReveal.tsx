import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { usePreventScreenCapture } from 'expo-screen-capture';
import Svg, { Circle } from 'react-native-svg';
import { Button, Card, Note, P } from '../../ui/ui';
import { type, useTheme } from '../../ui/theme';
import { IssuerFrame } from '../../../modules/issuer-frame';
import { siteBase } from '../../session';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { pinOk } from '../../account';
import { Hint, Page, PinField, Safety, firm, useNow, useRun } from './parts';

// Card details, by the site's rules: the PIN first (the database checks it and the limits), then the card issuer's own secure
// page in a closed frame, for 60 seconds. The number, expiry and code are drawn by the issuer inside that frame. They never
// pass through PiggyBank's server or this app's code, so there is nothing to log or store. The frame closes when the time is
// up, when the screen is left or when another app comes to the front, and screenshots are blocked while the page is open.
export function AccountCardsItemReveal({ id }: { id: string }) {
  return <Page title="Card details" load={() => acct.cards()} deps={[id]}>{(d) => { const c = d.cards.find((x) => x.id === id); return c && !['active', 'frozen'].includes(c.status) ? <Hint>{c.status === 'pending_issue' ? 'This card is still being made. Its details show here once it works.' : 'This card has ended, so there are no details to show.'}</Hint> : c ? <Body id={id} label={c.label} /> : <Hint>That card was not found.</Hint>; }}</Page>;
}
function Ring({ left, of }: { left: number; of: number }) {
  const { c } = useTheme();
  const r = 20, len = 2 * Math.PI * r;
  return (
    <View accessible accessibilityRole="timer" accessibilityLabel={`Hides in ${left} seconds`} style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={52} height={52} style={{ position: 'absolute' }}><Circle cx={26} cy={26} r={r} stroke={c.surface} strokeWidth={5} fill="none" /><Circle cx={26} cy={26} r={r} stroke={c.ink} strokeWidth={5} fill="none" strokeDasharray={`${len}`} strokeDashoffset={len * (1 - left / Math.max(of, 1))} strokeLinecap="round" transform="rotate(-90 26 26)" /></Svg>
      <Text allowFontScaling={false} style={{ color: c.text, fontSize: 15, fontWeight: '800' }}>{left}</Text>
    </View>
  );
}
function Shown({ url, secs, of, hide, fail }: { url: string; secs: number; of: number; hide: () => void; fail: () => void }) {
  const { c } = useTheme();
  usePreventScreenCapture('card-details');
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Ring left={secs} of={of} /><Text style={{ flex: 1, color: c.text, fontSize: type.body, lineHeight: 22 }}>Only you can see this. Your card issuer shows it, not PiggyBank.</Text></View>
      <IssuerFrame url={url} color={c.ink} background={c.surface} onFail={fail} />
      <Button title="Hide now" onPress={hide} />
    </Card>
  );
}
function Body({ id, label }: { id: string; label: string }) {
  const nav = useNav();
  const [pin, setPin] = useState('');
  const [open, setOpen] = useState<{ url: string; until: number; of: number } | null>(null);
  const [why, setWhy] = useState<null | 'time' | 'away' | 'hidden' | 'failed'>(null);
  const now = useNow(500);
  const { busy, run, note } = useRun();
  const shown = useRef(false);
  const close = useCallback((w: 'time' | 'away' | 'hidden' | 'failed') => { shown.current = false; setOpen(null); setWhy(w); }, []);
  useEffect(() => { const s = AppState.addEventListener('change', (a) => { if (a === 'background' && shown.current) close('away'); }); return () => s.remove(); }, [close]);
  const secs = open ? Math.max(0, Math.ceil((open.until - Math.max(now, Date.now() - 1000)) / 1000)) : 0;
  useEffect(() => { if (open && secs === 0) close('time'); }, [open, secs, close]);
  const show = async () => {
    setWhy(null);
    const p = pin; setPin('');
    await run(async () => {
      const r = await acct.reveal(id, p);
      if (!r.ok) return r;
      const url = r.data.url.startsWith('/') ? `${siteBase}${r.data.url}` : r.data.url;
      firm(); shown.current = true;
      setOpen({ url, until: Date.now() + r.data.seconds * 1000, of: r.data.seconds });
      return { ok: true as const, data: { say: '' } };
    }, '');
  };
  if (open) return <Shown url={open.url} secs={Math.min(secs, open.of)} of={open.of} hide={() => close('hidden')} fail={() => close('failed')} />;
  return (
    <Card>
      <P>{`Enter your PIN to see the number, expiry and code of ${label}.`}</P>
      <Hint>They show for 60 seconds, inside the card issuer's own secure page. PiggyBank never sees, stores or sends them.</Hint>
      <PinField value={pin} onChange={setPin} />
      <Button title={busy ? 'Checking' : 'Show card details'} busy={busy} disabled={!pinOk(pin)} onPress={show} />
      {why ? <Note kind={why === 'failed' ? 'bad' : 'ok'}>{why === 'failed' ? 'The card issuer did not answer. Try again in a minute.' : why === 'away' ? 'Hidden while another app was open.' : why === 'time' ? 'The time is up, so the details are hidden again.' : 'Hidden again.'}</Note> : note}
      <Button title="Back to your cards" kind="quiet" onPress={nav.pop} />
      <Safety />
    </Card>
  );
}
