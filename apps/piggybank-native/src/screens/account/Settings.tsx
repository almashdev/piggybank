import { useEffect, useState } from 'react';
import { Linking, Switch, Text, View } from 'react-native';
import type { NotifyPrefs } from '../../api';
import { useAuth } from '../../auth';
import { api, biometricOn, setBiometric } from '../../session';
import { turnOffAlerts, turnOnAlerts } from '../../push';
import { Button, Card, Field, H1, Note, P, Screen, Skeleton, success } from '@almash/kit/native-app/ui';
import { useTheme } from '@almash/kit/native-app/theme';
import { space } from '@almash/kit/native-app/theme';

const LABEL: Record<string, string> = { card: 'Your card', concierge: 'Concierge orders', support: 'Support replies', account: 'Your account' };
const CHANNEL = { email: 'Email', push: 'Alert', telegram: 'Telegram' } as const;
export function Settings() {
  const { signOutCustomer } = useAuth();
  const { c } = useTheme();
  const [p, setP] = useState<NotifyPrefs | null>(null); const [bio, setBio] = useState(false);
  const [qf, setQf] = useState(''); const [qt, setQt] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { api.notifications().then((r) => { if (r.ok) { setP(r.data); setQf(r.data.quiet_from === null ? '' : String(r.data.quiet_from)); setQt(r.data.quiet_to === null ? '' : String(r.data.quiet_to)); } }); biometricOn().then(setBio); }, []);
  const flip = (topic: string, ch: keyof typeof CHANNEL) => setP((x) => x && { ...x, topics: x.topics.map((t) => (t.topic === topic ? { ...t, [ch]: !t[ch] } : t)) });
  async function save() {
    if (!p) return;
    setBusy(true);
    const prefs: Record<string, boolean> = {};
    for (const t of p.topics) for (const ch of Object.keys(CHANNEL) as Array<keyof typeof CHANNEL>) prefs[`${t.topic}.${ch}`] = t[ch];
    const r = await api.saveNotifications({ frequency: p.frequency, quiet_from: qf, quiet_to: qt, prefs });
    setBusy(false);
    setMsg(r.ok ? { kind: 'ok', text: 'Saved. Security, price and payment notices always come at once.' } : { kind: 'bad', text: r.error });
    if (r.ok) success();
  }
  return (
    <Screen>
        <H1>Settings</H1>
        <Card>
          <P>Phone alerts</P>
          <Button title="Turn alerts on" onPress={async () => { const r = await turnOnAlerts(); setMsg({ kind: r.ok ? 'ok' : 'bad', text: r.message }); }} />
          <Button kind="quiet" title="Stop alerts on this phone" onPress={async () => { await turnOffAlerts(); setMsg({ kind: 'ok', text: 'Alerts are off for this phone.' }); }} />
        </Card>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m }}>
            <Text style={{ flex: 1, fontSize: 16, color: c.text }}>Unlock with Face ID or fingerprint</Text>
            <Switch value={bio} onValueChange={async (v) => { if (await setBiometric(v)) setBio(v); }} accessibilityLabel="Unlock with Face ID or fingerprint" />
          </View>
        </Card>
        <Card>
          <P>What we send you</P>
          {p === null ? <Skeleton lines={3} /> : <>
            {p.topics.map((t) => (
              <View key={t.topic} style={{ gap: space.xs }}>
                <Text style={{ fontSize: 16, fontWeight: '600', color: c.text }}>{LABEL[t.topic] ?? t.topic}</Text>
                {t.locked_note ? <P quiet>{t.locked_note}</P> : null}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.l }}>
                  {(Object.keys(CHANNEL) as Array<keyof typeof CHANNEL>).map((ch) => (
                    <View key={ch} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                      <Switch value={t[ch]} onValueChange={() => flip(t.topic, ch)} accessibilityLabel={`${LABEL[t.topic] ?? t.topic} by ${CHANNEL[ch]}`} />
                      <Text style={{ color: c.text2 }}>{CHANNEL[ch]}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ))}
            <Text style={{ fontSize: 16, fontWeight: '600', color: c.text }}>How often</Text>
            <View style={{ flexDirection: 'row', gap: space.s, flexWrap: 'wrap' }}>
              {(['instant', 'daily', 'weekly'] as const).map((f) => <Button key={f} kind={p.frequency === f ? 'primary' : 'quiet'} title={f === 'instant' ? 'Straight away' : f === 'daily' ? 'Daily' : 'Weekly'} onPress={() => setP({ ...p, frequency: f })} />)}
            </View>
            <Field label="Quiet from (hour, 0 to 23, Toronto time)" value={qf} onChangeText={setQf} keyboardType="number-pad" maxLength={2} />
            <Field label="Quiet until (hour, 0 to 23)" value={qt} onChangeText={setQt} keyboardType="number-pad" maxLength={2} />
          </>}
          <Button title="Save choices" onPress={save} busy={busy} disabled={!p} />
        </Card>
        {msg ? <Note kind={msg.kind}>{msg.text}</Note> : null}
        <Card>
          <Button kind="quiet" title="Delete my account" onPress={() => Linking.openURL('https://piggybank.cards/account/settings')} />
          <Button kind="quiet" title="Sign out" onPress={async () => { await api.signOut().catch(() => null); await signOutCustomer(); }} />
        </Card>
    </Screen>
  );
}
