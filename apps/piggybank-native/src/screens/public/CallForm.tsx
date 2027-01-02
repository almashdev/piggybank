import { useState } from 'react';
import { Linking, View } from 'react-native';
import { APPLE_RELAY_NOTE, isAppleRelay } from '@almash/kit/forms/apple-relay';
import { FormVoice } from '@almash/kit/native-app/voice-slot';
import type { CallBlock } from '../../blocks';
import { callWhen, OUR_ZONE, ownZone, slotDays, zoneWord } from '../../call-times';
import { siteBase } from '../../session';
import { Button, Card, Field, H2, Note, P, Said } from '../../ui/ui';
import { PickField } from '../../ui/pickers';
import { space } from '../../ui/theme';
import { Check } from './Forms';
import { pub, useOpen, visitorId } from './store';

// A call about the licence, as on the website: book it on the licensing page, and see, join, move or cancel it with its private link.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Said2 = { ok: boolean; text: string } | null;

function When({ slots, at, set }: { slots: string[]; at: string; set: (iso: string) => void }) {
  const tz = ownZone(), days = slotDays(slots, tz), open = days.find((d) => d.slots.some(([iso]) => iso === at)) ?? days[0]!;
  return (<>
    <PickField label="Day" value={open.day} options={days.map((d) => [d.day, d.day])} onChange={(v) => set(days.find((d) => d.day === v)!.slots[0]![0])} />
    <PickField label="Time" value={at || open.slots[0]![0]} options={open.slots} onChange={set} />
    <P quiet>{`${zoneWord(tz)}${tz === OUR_ZONE ? '' : ', the time zone of your phone'}.`}</P>
  </>);
}

function Book({ b }: { b: CallBlock }) {
  const open = useOpen();
  const [slots, setSlots] = useState(b.slots), [at, setAt] = useState(''), [v, setV] = useState({ name: '', email: '', message: '' }), [news, setNews] = useState(false);
  const [msg, setMsg] = useState<Said2>(null), [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (t: string) => setV((o) => ({ ...o, [k]: t }));
  if (!slots.length && !msg?.ok) return <P>Every time of the next two weeks is taken. Write to us below and we find a time.</P>;
  const submit = async () => {
    const missing = [!v.name.trim() && 'Name', !EMAIL.test(v.email.trim()) && 'Email'].filter(Boolean);
    if (missing.length) return setMsg({ ok: false, text: `Check: ${missing.join(', ')}.` });
    setBusy(true); setMsg(null);
    const r = await pub.callBook({ ...v, email: v.email.trim(), at: at || slots[0]!, tz: ownZone(), consent_marketing: news, vid: await visitorId() });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setSlots(r.data.slots ?? []); setAt(''); setMsg({ ok: r.data.booked === true, text: r.data.message });   // the list is the new one
    if (r.data.booked) setV({ name: '', email: '', message: '' });
  };
  return (
    <Card>
      <When slots={slots} at={at} set={setAt} />
      <FormVoice fields={[{ id: 'name', label: 'Name', kind: 'text' }, { id: 'email', label: 'Email', kind: 'email' }, { id: 'message', label: 'What does your business offer?', kind: 'long' }]} values={v} onFill={(got) => setV((o) => ({ ...o, ...got }))} />
      <Field label="Name" value={v.name} onChangeText={set('name')} autoComplete="name" maxLength={120} />
      <Field label="Email" value={v.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} />
      {isAppleRelay(v.email) ? <Note kind="warn">{APPLE_RELAY_NOTE}</Note> : null}
      <Field label="What does your business offer? (optional)" value={v.message} onChangeText={set('message')} multiline maxLength={2000} style={{ minHeight: 96 }} />
      <Check on={news} set={setNews} label="Also send me PiggyBank news by email. Optional." />
      {msg ? <Said ok={msg.ok}>{msg.text}</Said> : null}
      <Button title="Book the call" onPress={submit} busy={busy} />
    </Card>
  );
}

function Mine({ b, onChange }: { b: CallBlock; onChange: (b: CallBlock) => void }) {
  const c = b.call!, open = useOpen(), [at, setAt] = useState(''), [msg, setMsg] = useState<Said2>(null), [busy, setBusy] = useState('');
  const on = c.status === 'planned' && !c.over, free = b.slots.filter((s) => Date.parse(s) !== Date.parse(c.at));
  const go = async (cancel: boolean) => {
    setBusy(cancel ? 'cancel' : 'move'); setMsg(null);
    const r = await pub.callChange(cancel ? { token: c.token, cancel } : { token: c.token, at: at || free[0]! });
    setBusy('');
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: !r.data.refused, text: r.data.message }); setAt(''); if (r.data.call) onChange(r.data.call);
  };
  return (
    <View style={{ gap: space.m }}>
      <Card>
        <H2>{on ? 'Your call is booked' : c.status === 'cancelled' ? 'This call is cancelled' : 'This call is over'}</H2>
        <P>{`${callWhen(c.at, on ? ownZone() : c.tz)}${on ? `. About ${b.minutes} minutes. We emailed you the link and the entry for your calendar.` : '.'}`}</P>
        {msg ? <Said ok={msg.ok}>{msg.text}</Said> : null}
        {on ? <>
          {c.link ? <Button title="Join the call" onPress={() => void Linking.openURL(c.link!)} /> : <P quiet>Our team sends you the link before the call.</P>}
          <Button title="Add to calendar" kind="quiet" onPress={() => void Linking.openURL(`${siteBase}/call/${c.token}/calendar`)} />
        </> : <Button title="Book another call" onPress={() => open('/licensing')} />}
      </Card>
      {on ? <Card><H2>Move or cancel it</H2>
        {free.length ? <><When slots={free} at={at} set={setAt} /><Button title="Move the call" kind="quiet" busy={busy === 'move'} onPress={() => void go(false)} /></> : <P>No other time is available in the next two weeks. Answer our email and we find one.</P>}
        <Button title="Cancel the call" kind="quiet" busy={busy === 'cancel'} confirm={{ title: 'Cancel the call?', body: 'We confirm it by email.', yes: 'Cancel the call' }} onPress={() => void go(true)} />
      </Card> : null}
    </View>
  );
}

export function CallView({ b: start }: { b: CallBlock }) {
  const [b, setB] = useState(start);
  return b.call ? <Mine b={b} onChange={setB} /> : <Book b={b} />;
}
