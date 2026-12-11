import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { Button, Field, Note, Pressy, Sheet } from '@almash/kit/native-app/ui';
import { radius, space, type, useTheme } from '@almash/kit/native-app/theme';
import { pathOfLink } from '../../routes';
import type { ChatMsg } from '../../publicApi';
import { chatKey, getConsent, pub, setConsent, useOpen, useShell, type Choice } from './store';

// What the site wraps round every page: the cookie notice (Accept or Decline, asked once), the chat button and panel (when the
// site's chat is on), and links that open the app (https://piggybank.cards/fees or piggybank://fees) landing on the right screen.
function Consent() {
  const { c } = useTheme();
  const open = useOpen();
  const [asked, setAsked] = useState<boolean | null>(null);
  useEffect(() => { getConsent().then((v) => setAsked(v !== null)); }, []);
  if (asked !== false) return null;
  const choose = (v: Choice) => { setAsked(true); setConsent(v); };
  return (
    <View accessibilityRole="alert" style={{ position: 'absolute', left: space.m, right: space.m, bottom: space.m, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius.outer, padding: space.l, gap: space.m, zIndex: 5 }}>
      <Text style={{ color: c.text, fontSize: type.body }}>We count visits with our own first-party id. No ad trackers, nothing shared. <Text onPress={() => open('/legal/cookies')} style={{ color: c.ink, textDecorationLine: 'underline' }}>Read more</Text>.</Text>
      <View style={{ flexDirection: 'row', gap: space.s }}><View style={{ flex: 1 }}><Button title="Accept" onPress={() => choose('yes')} /></View><View style={{ flex: 1 }}><Button title="Decline" kind="quiet" onPress={() => choose('no')} /></View></View>
    </View>
  );
}

const WHO: Record<ChatMsg['sender'], string> = { visitor: 'You', staff: 'PiggyBank team', ai: 'PiggyBank assistant (automatic)', system: 'PiggyBank' };
function Chat({ greeting, onClose }: { greeting: string; onClose: () => void }) {
  const { c } = useTheme();
  const [msgs, setMsgs] = useState<ChatMsg[]>([]); const [text, setText] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const key = useRef<string | null>(null); const last = useRef(0);
  const merge = (inc: ChatMsg[]) => { if (!inc.length) return; setMsgs((old) => { const seen = new Set(old.map((m) => m.id)); return [...old, ...inc.filter((m) => !seen.has(m.id))]; }); last.current = Math.max(last.current, ...inc.map((m) => m.id)); };
  useEffect(() => {
    let live = true;
    const pull = async () => { key.current ??= await chatKey(); if (!key.current || !live) return; const r = await pub.chatRead(key.current, last.current); if (r.ok && live) merge(r.data.messages); };
    pull();
    const t = setInterval(pull, 5000);   // asks for new messages every five seconds while the panel is open, like the site
    return () => { live = false; clearInterval(t); };
  }, []);
  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    key.current ??= await chatKey();
    if (!key.current) return setErr('Could not send. Check your connection and try again.');
    setBusy(true); setErr('');
    const r = await pub.chatSend(key.current, body, '/');
    setBusy(false);
    if (r.ok) { setText(''); merge(r.data.messages); } else setErr(r.error);
  };
  return (
    <Sheet open onClose={onClose} title="Chat with us">
      <ScrollView style={{ maxHeight: 280 }} contentContainerStyle={{ gap: space.s }}>
        <View style={{ alignSelf: 'flex-start', maxWidth: '85%', backgroundColor: c.surface, padding: space.m, borderRadius: radius.inner }}><Text style={{ color: c.text }}>{greeting}</Text><Text style={{ color: c.text2, fontSize: type.small }}>PiggyBank</Text></View>
        {msgs.map((m) => <View key={m.id} style={{ alignSelf: m.sender === 'visitor' ? 'flex-end' : 'flex-start', maxWidth: '85%', backgroundColor: m.sender === 'visitor' ? c.ink : c.surface, padding: space.m, borderRadius: radius.inner }}><Text style={{ color: m.sender === 'visitor' ? c.onInk : c.text }}>{m.body}</Text><Text style={{ color: m.sender === 'visitor' ? c.onInk : c.text2, fontSize: type.small }}>{WHO[m.sender]}</Text></View>)}
      </ScrollView>
      {err ? <Note kind="bad">{err}</Note> : null}
      <Field label="Your message" value={text} onChangeText={setText} multiline maxLength={1000} placeholder="Type your question" />
      <Button title="Send" onPress={send} busy={busy} />
    </Sheet>
  );
}

let initialDone = false;
export function Chrome({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const s = useShell();
  const open = useOpen();
  const [chat, setChat] = useState(false);
  useEffect(() => {
    const go = (url: string | null) => { const p = url ? pathOfLink(url) : null; if (p) open(p); };
    if (!initialDone) { initialDone = true; Linking.getInitialURL().then(go).catch(() => undefined); }
    const sub = Linking.addEventListener('url', (e) => go(e.url));
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <View style={{ flex: 1 }}>
      {children}
      {s?.chat_on ? <View style={{ position: 'absolute', right: space.m, bottom: space.m }}><Pressy label="Chat with us" onPress={() => setChat(true)}><View style={{ minHeight: 44, paddingHorizontal: space.l, justifyContent: 'center', borderRadius: 999, backgroundColor: c.ink }}><Text style={{ color: c.onInk, fontWeight: '700' }}>Chat with us</Text></View></Pressy></View> : null}
      {chat && s ? <Chat greeting={s.chat_greeting} onClose={() => setChat(false)} /> : null}
      <Consent />
    </View>
  );
}
