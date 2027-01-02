import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useAiAsk } from '@almash/kit/native-app/AiAsk';
import { Button, Card, Field, Note, Pressy, Sheet } from '../../ui/ui';
import { radius, space, type, useTheme } from '../../ui/theme';
import type { ChatMsg } from '../../publicApi';
import { chatKey, pub, setConsent, useConsent, useOpen } from './store';
import { unsent } from './unsent';

// What the site wraps round every page: the cookie question (Accept or Decline, asked once), and the chat when the site's chat
// is on. The question stands in the page, never over it. The chat and the sign-in are buttons in the bar at the top (src/shell.tsx).
export function ConsentCard() {
  const { c } = useTheme();
  const open = useOpen();
  const asked = useConsent();
  if (asked !== null) return null;
  return (
    <Card>
      <Text style={{ color: c.text, fontSize: type.body, lineHeight: 23 }}>May we count your visits? We use our own visitor id only: no ad trackers, nothing shared.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        <View style={{ flexGrow: 1 }}><Button title="Accept" onPress={() => setConsent('yes')} /></View><View style={{ flexGrow: 1 }}><Button title="Decline" kind="quiet" onPress={() => { void setConsent('no'); void unsent.forget(); }} /></View>
      </View>
      <Pressy role="link" label="Read about cookies" onPress={() => open('/legal/cookies')}><Text style={{ color: c.ink, fontWeight: '600' }}>Read about cookies</Text></Pressy>
    </Card>
  );
}

const WHO: Record<ChatMsg['sender'], string> = { visitor: 'You', staff: 'PiggyBank team', ai: 'PiggyBank assistant (automatic)', system: 'PiggyBank' };
function Bubble({ mine, who, text }: { mine?: boolean; who: string; text: string }) {
  const { c } = useTheme();
  return <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', gap: 2, backgroundColor: mine ? c.ink : c.surface, padding: space.m, borderRadius: radius.inner }}><Text style={{ color: mine ? c.onInk : c.text, fontSize: type.body, lineHeight: 22 }}>{text}</Text><Text style={{ color: mine ? c.onInk : c.text2, fontSize: type.small }}>{who}</Text></View>;
}
export function Chat({ greeting, onClose }: { greeting: string; onClose: () => void }) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]); const [text, setText] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [known, setKnown] = useState<boolean | null>(null); const [ask, setAsk] = useState(false); const [mail, setMail] = useState(''); const [tg, setTg] = useState(''); const [saved, setSaved] = useState(false);
  const ai = useAiAsk(); // the first words of a chat wait for the person's yes (App Store rule 5.1.2(i))
  const key = useRef<string | null>(null); const last = useRef(0);
  const merge = (inc: ChatMsg[]) => { if (!inc.length) return; setMsgs((old) => { const seen = new Set(old.map((m) => m.id)); return [...old, ...inc.filter((m) => !seen.has(m.id))]; }); last.current = Math.max(last.current, ...inc.map((m) => m.id)); };
  useEffect(() => {
    let live = true;
    const pull = async () => { key.current ??= await chatKey(); if (!key.current || !live) return; const r = await pub.chatRead(key.current, last.current); if (r.ok && live) { setKnown(r.data.contact ?? null); merge(r.data.messages); } };
    void pull();
    const t = setInterval(pull, 5000);   // asks for new messages every five seconds while the panel is open, like the site
    return () => { live = false; clearInterval(t); };
  }, []);
  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setErr('');
    key.current ??= await chatKey();
    const r = key.current ? await pub.chatSend(key.current, body, '/') : null;
    setBusy(false);
    if (r?.ok) { setText(''); merge(r.data.messages); } else setErr(r?.error ?? 'Your message was not sent. Check your connection and try again.');
  };
  const leave = async () => {
    if (!key.current || busy) return;
    setBusy(true); setErr('');
    const r = await pub.chatContact(key.current, mail.trim(), tg.trim());
    setBusy(false);
    if (r.ok) { setKnown(true); setSaved(true); } else setErr(r.error);
  };
  return (
    <Sheet open talk onClose={onClose} title="Chat with us" foot={ai.card ?? <>
      {err ? <Note kind="bad">{err}</Note> : ai.note ? <Note kind="bad">{ai.note}</Note> : null}
      <Field label="Your message" value={text} onChangeText={setText} multiline maxLength={1000} placeholder="Type your question" />
      <Button title="Send" onPress={() => { if (text.trim()) ai.first(send); }} busy={busy} />
    </>}>
      <Bubble who="PiggyBank" text={greeting} />
      {msgs.map((m) => <Bubble key={m.id} mine={m.sender === 'visitor'} who={WHO[m.sender]} text={m.body} />)}
      {saved ? <Note kind="ok">Saved. If you leave, our answer comes to you there.</Note> : known === false && msgs.some((m) => m.sender === 'visitor') ? (!ask ? <Button title="Leaving? Tell us where to answer" kind="quiet" onPress={() => setAsk(true)} /> : <>
        <Field label="Email (optional)" value={mail} onChangeText={setMail} keyboardType="email-address" autoCapitalize="none" maxLength={254} />
        <Field label="Or your Telegram name" value={tg} onChangeText={setTg} autoCapitalize="none" maxLength={33} placeholder="@yourname" />
        <Button title="Save" kind="quiet" busy={busy} onPress={leave} /></>) : null}
    </Sheet>
  );
}
