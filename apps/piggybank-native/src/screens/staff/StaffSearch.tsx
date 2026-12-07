import { useState } from 'react';
import { View } from 'react-native';
import { Button, Field } from '@almash/kit/native-app/ui';
import { door } from '../../session';
import { StaffList, useGo } from './kit';
import { space } from '@almash/kit/native-app/theme';

interface H { kind: string; title: string; note: string | null; url: string }

// Find a lead, a cardholder, a concierge request, an invoice or a website chat by a name, an email, a number or an id.
export function StaffSearch({ q: first }: { q?: string }) {
  const [text, setText] = useState(first ?? '');
  const [q, setQ] = useState((first ?? '').trim().slice(0, 80));
  const go = useGo();
  return (
    <StaffList title="Search" purpose="Find a lead, a cardholder, a concierge request, an invoice or a website chat by a name, an email, a number or an id." deps={[q]}
      load={async () => (q.length >= 2 ? door.read<H[]>('staff', 'search', { q }) : { ok: true as const, data: [] as H[] })} empty={q.length >= 2 ? 'Nothing found.' : 'Type at least 2 characters, then search.'}
      extra={<View style={{ gap: space.s }}><Field label="Search for" value={text} onChangeText={setText} placeholder="email, name, invoice number" maxLength={80} returnKeyType="search" onSubmitEditing={() => setQ(text.trim().slice(0, 80))} autoCapitalize="none" /><Button title="Search" onPress={() => setQ(text.trim().slice(0, 80))} /></View>}
      rows={(rows) => rows.map((h, i) => ({ id: `${h.kind}${h.url}${i}`, title: h.title, detail: h.note ?? undefined, trailing: h.kind, onPress: () => go(h.url) }))} />
  );
}
