import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { Button, Card as Box, Empty, Reveal, H1, Note, P, Screen, Skeleton } from '@almash/kit/native-app/ui';
import { api } from '../../session';
import type { CardView, Me } from '../../api';

// Your card as the issuer has it now, masked. When the issuer does not answer, the last good copy with its time.
// Card numbers, CVV and PINs never reach the app: the site only returns what the issuer shows, masked.
export function CardScreen({ openSupport }: { openSupport: () => void }) {
  const [v, setV] = useState<CardView | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const [c, m] = await Promise.all([api.card(), api.me()]);
    if (c.ok) setV(c.data); else setErr(c.error);
    if (m.ok) setMe(m.data);
  }, []);
  useEffect(() => { Promise.resolve().then(load); }, [load]);
  if (!v && !err) return <Skeleton lines={3} />;
  return (
    <Screen>
      <H1>Your card</H1>
      {err ? <Note kind="bad">{err}</Note> : null}
      {me && !me.terms_ok ? <Box><P>We updated our terms. Read and accept them to keep using your account.</P><Button title="Accept the updated terms" onPress={async () => { await api.termsAck(); await load(); }} /></Box> : null}
      {v?.card ? <Reveal i={0}><Box><P>Status: {v.card.status}</P>{v.card.last4 ? <P>Card ending {v.card.last4}</P> : null}{v.card.balance ? <P>Balance: {v.card.balance} {v.card.currency ?? ''}</P> : null}
        {v.stale && v.as_of ? <Note kind="warn">The card provider is not answering. This is the last copy we have, from {new Date(v.as_of).toLocaleString()}.</Note> : null}</Box></Reveal>
        : <Empty title="No card yet" body={v?.reason === 'off' ? 'Card details are not switched on yet. Ask us in Telegram to get your card.' : 'We could not find a card on this account. Ask us in Telegram.'} />}
      <Button title="Message support" kind="quiet" onPress={openSupport} />
      <Button title="Open Telegram" kind="quiet" onPress={() => Linking.openURL('https://piggybank.cards/go/telegram')} />
    </Screen>
  );
}
