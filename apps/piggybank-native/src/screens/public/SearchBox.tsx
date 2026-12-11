import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Field, Note, P, Row } from '@almash/kit/native-app/ui';
import { space } from '@almash/kit/native-app/theme';
import { pub, useOpen } from './store';
import type { SearchHit } from '../../publicApi';

/** The site's /search: a field, then the results with their kind, title and snippet. Two letters at least; the server limits the rate. */
export function SearchBox() {
  const open = useOpen();
  const [q, setQ] = useState(''); const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ q: string; hits: SearchHit[]; limited: boolean } | null>(null); const [err, setErr] = useState('');
  const go = async () => {
    if (q.trim().length < 2) return setErr('Type at least two letters.');
    setBusy(true); setErr('');
    const r = await pub.search(q.trim());
    setBusy(false);
    if (r.ok) setRes(r.data); else setErr(r.error);
  };
  return (
    <View style={{ gap: space.m }}>
      <Field label="Search for" value={q} onChangeText={setQ} placeholder="fees, coins, top up" returnKeyType="search" onSubmitEditing={go} maxLength={80} autoCapitalize="none" />
      <Button title="Search" onPress={go} busy={busy} />
      {err ? <Note kind="bad">{err}</Note> : null}
      {res?.limited ? <Note kind="bad">Too many searches. Wait a minute and try again.</Note> : null}
      {res && !res.limited ? <P quiet>{res.hits.length === 0 ? 'Nothing found. Try one or two plain words, or ask in the bot.' : `${res.hits.length} ${res.hits.length === 1 ? 'result' : 'results'}`}</P> : null}
      {res && !res.limited ? <Card>{res.hits.map((h, i) => <Row key={h.path + i} title={h.title} detail={`${h.kind}: ${h.snippet}`} onPress={() => open(h.path)} />)}</Card> : null}
    </View>
  );
}
