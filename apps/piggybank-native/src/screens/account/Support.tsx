import { useState } from 'react';
import { Button, Field, H1, Note, P, Screen, success } from '@almash/kit/native-app/ui';
import { api } from '../../session';

// A message to the team. A person replies in the Updates tab and by email.
export function Support() {
  const [body, setBody] = useState(''); const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const send = async () => {
    if (body.trim().length < 3) return setMsg({ kind: 'bad', text: 'Write your question first.' });
    setBusy(true);
    const r = await api.support(body.trim());
    setBusy(false);
    if (r.ok) { setBody(''); success(); setMsg({ kind: 'ok', text: 'Sent. A person will reply here and by email.' }); } else setMsg({ kind: 'bad', text: r.error });
  };
  return (
    <Screen>
      <H1>Support</H1>
      <P quiet>Ask about your card, a top-up or a concierge order. Never send a card number, CVV, PIN or seed phrase.</P>
      <Field label="Your message" value={body} onChangeText={setBody} multiline numberOfLines={5} maxLength={4000} returnKeyType="send" enterKeyHint="send" style={{ minHeight: 120, textAlignVertical: 'top' }} />
      <Button title="Send" onPress={send} busy={busy} />
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}
    </Screen>
  );
}
