import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, Field, Note, Said } from '../../ui/ui';
import { space, type, useTheme } from '../../ui/theme';
import { Icon } from '../../icons';
import { pub, visitorId } from './store';
import { useUnsentForm } from '@almash/kit/leads/app';
import { unsent } from './unsent';
import { FormVoice } from '@almash/kit/native-app/voice-slot';
import type { VoiceField } from '@almash/kit/src/dictation/spoken.ts';
import { APPLE_RELAY_NOTE, isAppleRelay } from '@almash/kit/forms/apple-relay';

// The site's forms (LeadForm, ApplyForm), same fields and words. They keep what was typed, list what is missing beside the
// button, and show the server's answer in plain words.
export function Check({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => set(!on)} style={{ flexDirection: 'row', gap: space.m, alignItems: 'center', minHeight: 44 }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: c.ink, backgroundColor: on ? c.ink : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{on ? <Icon name="check" size={16} color={c.onInk} /> : null}</View>
      <Text style={{ flex: 1, color: c.text, fontSize: type.body }}>{label}</Text>
    </Pressable>
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function useForm(send: () => Promise<{ ok: true; data: { message: string } } | { ok: false; error: string }>) {
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => { setBusy(true); const r = await send(); setBusy(false); setMsg(r.ok ? { kind: 'ok', text: r.data.message } : { kind: 'bad', text: r.error }); return r.ok; };
  return { msg, busy, run, fail: (text: string) => setMsg({ kind: 'bad', text }) };
}

/** The email form of the home page and the contact page (withMessage). */
export function LeadForm({ form, path, withMessage }: { form: string; path: string; withMessage?: boolean }) {
  const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [message, setMessage] = useState(''); const [news, setNews] = useState(false);
  const keep = useUnsentForm(unsent, form, path, { name, email });
  const f = useForm(async () => pub.lead({ form, email: email.trim(), name, message, consent_marketing: news, path, vid: await visitorId() }));
  const submit = async () => {
    const missing = [!EMAIL.test(email.trim()) && 'Email', withMessage && !message.trim() && 'Your question'].filter(Boolean);
    if (missing.length) return f.fail(`Check: ${missing.join(', ')}.`);
    if (await f.run()) { keep.sent(); setEmail(''); setName(''); setMessage(''); }
  };
  return (
    <Card>
      <Field label="Email" value={email} onChangeText={setEmail} onBlur={keep.left} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} />
      {isAppleRelay(email) ? <Note kind="warn">{APPLE_RELAY_NOTE}</Note> : null}
      {withMessage ? <><Field label="Name (optional)" value={name} onChangeText={setName} onBlur={keep.left} autoComplete="given-name" maxLength={120} /><Field label="Your question" value={message} onChangeText={setMessage} multiline maxLength={2000} style={{ minHeight: 96 }} /></> : null}
      <Check on={news} set={setNews} label="Also send me PiggyBank news by email. Optional." />
      {f.msg ? <Said ok={f.msg.kind === 'ok'}>{f.msg.text}</Said> : null}
      <Button title="Send" onPress={submit} busy={f.busy} />
    </Card>
  );
}

/** News about the service by email (the status page). The answer is the same for every address. */
export function StatusUpdates() {
  const [email, setEmail] = useState('');
  const f = useForm(() => pub.statusUpdates(email.trim()));
  const submit = async () => { if (!EMAIL.test(email.trim())) return f.fail('Check: Email.'); if (await f.run()) setEmail(''); };
  return (
    <Card>
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} />
      {isAppleRelay(email) ? <Note kind="warn">{APPLE_RELAY_NOTE}</Note> : null}
      {f.msg ? <Said ok={f.msg.kind === 'ok'}>{f.msg.text}</Said> : null}
      <Button title="Send me updates" onPress={submit} busy={f.busy} />
    </Card>
  );
}

const VOICE: VoiceField[] = [{ id: 'name', label: 'Name', kind: 'text' }, { id: 'email', label: 'Email', kind: 'email' }, { id: 'telegram', label: 'Telegram name', kind: 'text' }, { id: 'note', label: 'Why this role', kind: 'long' }];
/** The application form of a role. */
export function ApplyForm({ slug }: { slug: string }) {
  const [v, setV] = useState({ name: '', email: '', telegram: '', link: '', note: '' });
  const set = (k: keyof typeof v) => (t: string) => setV((o) => ({ ...o, [k]: t }));
  const f = useForm(() => pub.apply({ slug, ...v, email: v.email.trim() }));
  const submit = async () => {
    const missing = [!v.name.trim() && 'Name', !EMAIL.test(v.email.trim()) && 'Email', !v.note.trim() && 'Why this role'].filter(Boolean);
    if (missing.length) return f.fail(`Check: ${missing.join(', ')}.`);
    await f.run();
  };
  return (
    <Card>
      <FormVoice fields={VOICE} values={v} onFill={(got) => setV((o) => ({ ...o, ...got }))} />
      <Field label="Name" value={v.name} onChangeText={set('name')} autoComplete="name" maxLength={120} />
      <Field label="Email" value={v.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} />
      {isAppleRelay(v.email) ? <Note kind="warn">{APPLE_RELAY_NOTE}</Note> : null}
      <Field label="Telegram name (optional)" value={v.telegram} onChangeText={set('telegram')} autoCapitalize="none" maxLength={64} />
      <Field label="Link to your work or profile (optional)" value={v.link} onChangeText={set('link')} keyboardType="url" autoCapitalize="none" maxLength={300} />
      <Field label="Why this role" value={v.note} onChangeText={set('note')} multiline maxLength={3000} style={{ minHeight: 120 }} />
      {f.msg ? <Said ok={f.msg.kind === 'ok'}>{f.msg.text}</Said> : null}
      <Button title="Send my application" onPress={submit} busy={f.busy} />
    </Card>
  );
}
