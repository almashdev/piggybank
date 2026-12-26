import { useRef, useState } from 'react';
import { door } from '../../session';
import { StaffList, useGo } from './kit';

interface H { kind: string; title: string; note: string | null; url: string }

// Find a lead, a cardholder, a concierge request, an invoice or a website chat by a name, an email, a number or an id. The field is
// the one under the bar at the top: Search on the keyboard asks.
export function StaffSearch({ q: first }: { q?: string }) {
  const [text, setText] = useState(first ?? '');
  const [q, setQ] = useState((first ?? '').trim().slice(0, 80));
  const now = useRef(text);   // clearing the field also asks, in the same moment
  const go = useGo();
  return (
    <StaffList title="Search" purpose="Find a lead, a cardholder, a concierge request, an invoice or a website chat by a name, an email, a number or an id." deps={[q]}
      load={async () => (q.length >= 2 ? door.read<H[]>('staff', 'search', { q }) : { ok: true as const, data: [] as H[] })} empty={q.length >= 2 ? 'Nothing found.' : 'Type at least 2 characters, then press Search on the keyboard.'}
      find={{ placeholder: 'Email, name, invoice number', value: text, onChange: (v) => { now.current = v; setText(v); }, onSubmit: () => setQ(now.current.trim().slice(0, 80)) }}
      rows={(rows) => rows.map((h, i) => ({ id: `${h.kind}${h.url}${i}`, title: h.title, detail: h.note ?? undefined, trailing: h.kind, onPress: () => go(h.url) }))} />
  );
}
