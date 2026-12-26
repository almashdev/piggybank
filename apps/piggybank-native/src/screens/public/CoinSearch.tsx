import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Card, Field, Note, P, Row } from '../../ui/ui';
import { space } from '../../ui/theme';
import { CoinDot } from './Coin';
import { pub, useOpen } from './store';
import type { CoinHit } from '../../publicApi';

/** The site's coin finder: finds one of the thousands of coins by name or symbol as you type. */
export function CoinSearch() {
  const open = useOpen();
  const [q, setQ] = useState(''), [hits, setHits] = useState<CoinHit[] | null>(null), [err, setErr] = useState(''), turn = useRef(0), wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => { turn.current++; clearTimeout(wait.current); }, []);
  const type = (v: string) => {
    setQ(v); clearTimeout(wait.current);
    const n = ++turn.current; if (!v.trim()) { setHits(null); setErr(''); return; }
    wait.current = setTimeout(async () => { const r = await pub.coins(v.trim()); if (n !== turn.current) return; if (r.ok && Array.isArray(r.data.items)) { setHits(r.data.items); setErr(''); } else setErr(r.ok ? 'Something went wrong. Try again.' : r.error); }, 200);
  };
  return (
    <View style={{ gap: space.s }}>
      <Field label="Coin name or symbol" value={q} onChangeText={type} placeholder="Bitcoin, SOL, USDT" autoCapitalize="none" autoCorrect={false} autoComplete="off" returnKeyType="search" maxLength={40} />
      {err ? <Note kind="bad">{err}</Note> : null}
      {hits?.length ? <Card>{hits.map((h) => <Row key={h.path} title={h.name} trailing={h.symbol} lead={<CoinDot symbol={h.symbol} />} onPress={() => open(h.path)} />)}</Card> : hits ? <P quiet>No coin by that name. Check the spelling, or ask in the bot.</P> : null}
    </View>
  );
}
