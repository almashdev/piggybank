import { useState } from 'react';
import { Button, Field, P } from '@almash/kit/native-app/ui';
import { acct } from '../../account-api';
import { api } from '../../session';
import { at } from '../../account';
import { Bubble, Hint, Page, Safety, Section, useRun } from './parts';

// A message to the team and the conversation so far. A person replies here (Updates) and by email. Support never messages first.
export function Support() {
  return <Page title="Support" load={() => acct.supportLog()}>{(msgs, reload) => <Body msgs={msgs} reload={reload} />}</Page>;
}
function Body({ msgs, reload }: { msgs: Array<{ at: string; direction: 'in' | 'out'; body: string }>; reload: () => Promise<void> }) {
  const [body, setBody] = useState('');
  const { busy, run, note } = useRun(async () => { setBody(''); await reload(); });
  return (
    <>
      <P quiet>Ask about your card, a top-up or a concierge order. Never send a card number, CVV, PIN or seed phrase.</P>
      <Section title="Messages">{msgs.length ? msgs.map((m) => <Bubble key={m.at + m.direction} out={m.direction === 'out'} body={m.body} meta={`${m.direction === 'in' ? 'You' : 'PiggyBank'} · ${at(m.at)}`} />) : <Hint>No messages yet.</Hint>}</Section>
      <Field label="Your message" value={body} onChangeText={setBody} multiline numberOfLines={5} maxLength={4000} returnKeyType="send" enterKeyHint="send" style={{ minHeight: 120, textAlignVertical: 'top' }} />
      <Button title="Send to support" busy={busy} onPress={() => body.trim().length < 3 ? run(async () => ({ ok: false as const, code: 'bad_request' as const, error: 'Write your question first.' })) : run(() => api.support(body.trim()).then((r) => (r.ok ? { ok: true as const, data: { say: 'Sent. A person will reply here and by email.' } } : r)))} />
      {note}
      <Safety />
    </>
  );
}
