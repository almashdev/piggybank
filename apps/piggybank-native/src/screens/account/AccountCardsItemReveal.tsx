import { useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { Button, Card, Note, P } from '@almash/kit/native-app/ui';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { pinOk } from '../../account';
import { Hint, Page, PinField, Safety, useNow, useRun } from './parts';

// Card details, by the site's rules: the PIN first (the database checks it and the limits), then the card issuer's own
// secure page for 60 seconds. The number, expiry and code are shown only there. They never pass through PiggyBank's
// server or this app, so there is nothing to log or store. The view closes when the time is up or the app leaves the screen.
export function AccountCardsItemReveal({ id }: { id: string }) {
  return <Page title="Card details" load={() => acct.cards()} deps={[id]}>{(d) => { const c = d.cards.find((x) => x.id === id); return c ? <Body id={id} label={c.label} /> : <Hint>That card was not found.</Hint>; }}</Page>;
}
function Body({ id, label }: { id: string; label: string }) {
  const nav = useNav();
  const [pin, setPin] = useState('');
  const [open, setOpen] = useState<{ url: string; until: number } | null>(null);
  const [away, setAway] = useState(false);
  const [ended, setEnded] = useState(false);
  const now = useNow(500);
  const { busy, run, note } = useRun();
  const url = useRef<string | null>(null);
  useEffect(() => { const s = AppState.addEventListener('change', (a) => { if (a !== 'active' && url.current) { url.current = null; setOpen(null); setAway(true); } }); return () => s.remove(); }, []);
  const secs = open ? Math.max(0, Math.ceil((open.until - now) / 1000)) : 0;
  useEffect(() => { if (open && secs === 0) { url.current = null; setOpen(null); setEnded(true); } }, [open, secs]);
  const show = async () => {
    setAway(false); setEnded(false);
    await run(async () => {
      const r = await acct.reveal(id, pin);
      setPin('');
      if (!r.ok) return r;
      url.current = r.data.url; setOpen({ url: r.data.url, until: Date.now() + r.data.seconds * 1000 });
      await Linking.openURL(r.data.url);
      return { ok: true as const, data: { say: 'The card issuer shows your details on its own secure page.' } };
    });
  };
  if (open) return (
    <Card>
      <P>Only you can see this. Hides in {secs}s.</P>
      <Hint>Your card issuer shows the number, expiry and code on its own secure page. Come back here to hide it.</Hint>
      <Button title="Open the secure page again" kind="quiet" onPress={() => Linking.openURL(open.url)} />
      <Button title="Hide now" onPress={() => { url.current = null; setOpen(null); setEnded(true); }} />
    </Card>
  );
  return (
    <Card>
      <Hint>{`Enter your PIN to see the number, expiry and code of ${label}. They show for 60 seconds on the card issuer's secure page, and are never stored or sent by PiggyBank.`}</Hint>
      <PinField value={pin} onChange={setPin} />
      {away ? <Note kind="warn">Hidden while the app was in the background. Open the details again to see them.</Note> : null}
      {ended && !away ? <Note kind="ok">Hidden again.</Note> : null}
      <Button title={busy ? 'Checking' : 'Show card details'} busy={busy} disabled={!pinOk(pin)} onPress={show} />
      {note}
      <Button title="Back to your cards" kind="quiet" onPress={nav.pop} />
      <Safety />
    </Card>
  );
}
