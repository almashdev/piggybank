import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Field, P } from '../../ui/ui';
import { PickField } from '../../ui/pickers';
import { Slider } from '../../ui/Slider';
import { radius, space, type, useTheme } from '../../ui/theme';
import { num, pct, referralEarns, rewards, topUp, typed, usd } from '../../shared/sums';
import type { TierIn, TopUpIn } from '../../blocks';
import { Choice, Kv } from '../account/parts';

// The site's calculators (features/site/calc.tsx), live in the app. The sums are the site's own (shared/sums.ts), and the fee, the tiers and
// the coins come from the server with the page.
const Label = ({ children }: { children: string }) => { const { c } = useTheme(); return <Text style={{ color: c.text2, fontSize: type.small, fontWeight: '600' }}>{children}</Text>; };
/** The answer: one big figure, the lines behind it, then the small print. */
function Out({ name, big, rows, children }: { name: string; big: string; rows: Array<[string, string]>; children?: ReactNode }) {
  const { c } = useTheme();
  return (
    <View accessibilityLiveRegion="polite" style={{ gap: space.m, padding: space.l, borderRadius: radius.inner, backgroundColor: c.surface }}>
      <View accessible><Text style={{ color: c.text2, fontSize: type.small }}>{name}</Text><Text numberOfLines={1} adjustsFontSizeToFit style={{ color: c.text, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{big}</Text></View>
      <Kv rows={rows} />
      {children}
    </View>
  );
}
function Range({ label, value, min, max, step, show, onChange }: { label: string; value: number; min: number; max: number; step: number; show: (n: number) => string; onChange: (n: number) => void }) {
  const { c } = useTheme();
  return (
    <View><View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.m }}><Label>{label}</Label><Text style={{ color: c.text, fontSize: type.h3, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{show(value)}</Text></View>
      <Slider label={label} text={show(value)} min={min} max={max} value={value} onChange={(v) => onChange(Math.max(min, Math.min(max, Math.round(v / step) * step)))} /></View>
  );
}
const TierPick = ({ tiers, value, set }: { tiers: TierIn[]; value: string; set: (k: string) => void }) => <View style={{ gap: space.xs }}><Label>Your tier</Label><Choice value={value} options={tiers.map((t) => [t.key, t.name] as [string, string])} onChange={set} /></View>;

export function TopUpCalc({ calc: k, onCta }: { calc: TopUpIn; onCta: () => void }) {
  const { c } = useTheme();
  const [mode, setMode] = useState<'target' | 'send'>('target'), [text, setText] = useState('1000');
  const symbols = [...new Set(k.assets.map((a) => a.symbol))], [pick, setCoin] = useState(''), coin = symbols.includes(pick) ? pick : symbols[0] ?? '';
  const n = typed(text), good = Number.isFinite(n) && n > 0 && n <= 1_000_000, q = topUp(mode, Math.round((good ? n : 0) * 100), k.fee_bps);
  return (
    <Card>
      <View style={{ gap: space.xs }}><Label>What do you know?</Label><Choice value={mode} options={[['target', 'What I want on the card'], ['send', 'What I am sending']]} onChange={setMode} /></View>
      <Field label={mode === 'target' ? 'On the card, in US dollars' : 'Crypto I send, in US dollars'} value={text} onChangeText={setText} keyboardType="decimal-pad" autoComplete="off" maxLength={12} selectTextOnFocus error={good ? undefined : 'Type an amount from $1 to $1,000,000.'} />
      <Choice value={String(n)} options={[100, 250, 1000, 5000].map((a) => [String(a), usd(a * 100)] as [string, string])} onChange={setText} />
      {symbols.length > 1 ? <PickField label="Coin" value={coin} options={symbols.map((s) => [s, s] as [string, string])} onChange={setCoin} /> : null}
      <Out name={mode === 'target' ? 'You send crypto worth' : 'Lands on your card'} big={usd(mode === 'target' ? q.send : q.net, true)} rows={[['You send', usd(q.send, true)], [`Our fee, ${pct(k.fee_bps)}`, usd(q.fee, true)], ['On the card', usd(q.net, true)]]}>
        <View style={{ gap: space.s }}>{k.assets.filter((a) => a.symbol === coin).map((a) => <View key={a.network} accessible><Text style={{ color: c.text, fontSize: type.body, fontWeight: '600' }}>{a.label}</Text><Text style={{ color: c.text2, fontSize: type.small, lineHeight: 20 }}>{`${a.eta}, from ${a.min} ${a.symbol}`}</Text></View>)}</View>
        <P quiet>{`Your wallet adds its own network fee. The rate is held for ${k.lock_min} minutes once the bot gives you a quote.`}</P>
        {k.cta ? <Button title={k.cta} icon="chat" onPress={onCta} /> : null}
      </Out>
    </Card>
  );
}
export function RewardsCalc({ tiers, pointCents, feeBps }: { tiers: TierIn[]; pointCents: number; feeBps: number }) {
  const [key, setKey] = useState(''), [spend, setSpend] = useState(1000), t = tiers.find((x) => x.key === key) ?? tiers[0];
  if (!t) return null;
  const max = Math.min(t.month_cents / 100, 25_000), s = Math.min(spend, max), r = rewards(s * 100, t, pointCents, feeBps), net = r.fee - r.value;
  return (
    <Card>
      <TierPick tiers={tiers} value={t.key} set={setKey} />
      <Range label="Card spending a month" value={s} min={100} max={max} step={100} show={(n) => usd(n * 100)} onChange={setSpend} />
      <P quiet>{`${t.name} earns ${num(t.rate)} ${t.rate === 1 ? 'point' : 'points'} for each dollar${t.cap_pts === null ? ', with no monthly cap' : `, up to ${num(t.cap_pts)} a month`}.${r.capped ? ' You have reached the cap at this amount.' : ''}`}</P>
      <Out name="Points a month" big={num(r.points)} rows={[['Worth on your card', `${usd(r.value, true)} a month`], ['In a year', usd(r.value * 12, true)], [`Topping up ${usd(s * 100)} costs`, usd(r.fee, true)], [net >= 0 ? 'Cost after points' : 'Ahead after points', `${usd(Math.abs(net), true)} a month`]]}>
        <P quiet>The top-up fee is in the sum on purpose, so you see what the card costs you in full.</P>
      </Out>
    </Card>
  );
}
export function ReferCalc({ tiers }: { tiers: TierIn[] }) {
  const [key, setKey] = useState(''), [friends, setFriends] = useState(5), [spend, setSpend] = useState(500), t = tiers.find((x) => x.key === key) ?? tiers[0];
  if (!t) return null;
  const month = referralEarns(friends, spend * 100, t.referral_bps);
  return (
    <Card>
      <TierPick tiers={tiers} value={t.key} set={setKey} />
      <Range label="Friends who use the card" value={friends} min={1} max={50} step={1} show={String} onChange={setFriends} />
      <Range label="What each one spends a month" value={spend} min={100} max={10_000} step={100} show={(n) => usd(n * 100)} onChange={setSpend} />
      <Out name="You earn a month" big={usd(month, true)} rows={[['Your share', pct(t.referral_bps)], ['They spend together', usd(friends * spend * 100)], ['In a year', usd(month * 12, true)]]}>
        <P quiet>An example from the numbers you set. What you earn depends on what your friends spend.</P>
      </Out>
    </Card>
  );
}
