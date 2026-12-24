import { useState } from 'react';
import { Button, Card, Empty, H2, Note, P } from '../../ui/ui';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { canBuyTier } from '../../flags';
import { day, pct, perDollar, usd, type Tier, type TierRow } from '../../account';
import { Bar, Choice, Hint, Kv, Page, PinField, Section, useRun } from './parts';

// Your tier and every tier: points, referral share, limits, perks, how to get it, and buying a paid tier from your balance.
export function AccountTier() {
  return <Page title="Your tier" load={() => acct.tier()}>{(d, reload) => <Body d={d} reload={reload} />}</Page>;
}
function Body({ d, reload }: { d: Tier; reload: () => Promise<void> }) {
  const cur = d.tiers.find((t) => t.key === d.tier) ?? d.tiers[0];
  if (!cur) return <Empty title="The tiers are not here right now" body="Pull down to ask again. Your points and your balance are safe." />;
  return (
    <>
      <Card><Hint>You are</Hint><H2>{cur.name}</H2>
        <Hint>{`${cur.design}. ${perDollar(cur.rate)}.${d.source === 'paid' && d.paid_until ? ` Paid until ${day(d.paid_until)}.` : ''}${d.my_vault ? ` Vault No. ${String(d.my_vault.number).padStart(3, '0')} (${d.my_vault.status}).` : ''}`}</Hint></Card>
      {d.grace_until ? <Note kind="warn">{`Your tier changes on ${day(d.grace_until)} unless your 90-day spend reaches the level again. Your points are never touched.`}</Note> : null}
      <Hint>Tiers follow your settled spend over the last 90 days: upgrades happen at once; a tier only goes down at the quarterly review, after 30 days' notice. A paid tier lasts its whole term.</Hint>
      {d.tiers.map((t) => <Row2 key={t.key} t={t} d={d} cur={cur} reload={reload} />)}
      <Section title="Points never go away"><Hint>A lower tier changes only what you earn from then on. Points you have stay yours, and points expire only after 12 months with no card spend, with reminders 30 and 7 days before.</Hint></Section>
    </>
  );
}
function Row2({ t, d, cur, reload }: { t: TierRow; d: Tier; cur: TierRow; reload: () => Promise<void> }) {
  const nav = useNav();
  const [pin, setPin] = useState('');
  const [num, setNum] = useState('');
  const { busy, run, note } = useRun(async () => { setPin(''); await reload(); });
  const buy = canBuyTier && !!t.price_cents && t.rank > cur.rank && (t.key !== 'vault' || d.vault_left > 0);
  return (
    <Card>
      <H2>{t.key === d.tier ? `${t.name} (yours)` : t.name}</H2>
      <Hint>{t.design}</Hint>
      <Kv rows={[['Points', `${t.rate} per $1 (${pct(t.rate * 50)} back)${t.cap ? `, up to ${t.cap.toLocaleString('en-US')} a month` : ''}`], ['Referral share', `${pct(t.referral_bps)} of what they spend`], ['Card limits', `${usd(t.day_usd * 100)} a day, ${usd(t.month_usd * 100)} a month`],
        ['Virtual cards', `${t.virtual_max}${t.disposable ? ' plus single-use' : ''}`], ['Support', `First reply within ${t.support_hours} hours`], ['Perks', t.perks],
        ['How to get it', `${t.qualify_cents ? `${usd(t.qualify_cents)} spend in 90 days` : 'Every account starts here'}${canBuyTier && t.price_cents ? ` or ${usd(t.price_cents)}${t.one_time ? ' once (metal card and 12 months)' : ' a year'}` : ''}`]]} />
      {t.rank > cur.rank && t.qualify_cents > 0 ? <Bar value={d.spend_90d_cents} max={t.qualify_cents} text={`${usd(d.spend_90d_cents)} of ${usd(t.qualify_cents)}`} /> : null}
      {t.key === 'vault' ? <Hint>{`${d.vault_left} of 100 numbered cards left.`}</Hint> : null}
      {buy ? <>
        {t.key === 'vault' ? <><P>Your number (empty: the next free one)</P><Choice value={num} options={[['', 'Next free'], ...d.vault_free.slice(0, 10).map((n) => [String(n), String(n).padStart(3, '0')] as [string, string])]} onChange={setNum} /></> : null}
        {(t.price_cents ?? 0) > 50000 ? <PinField value={pin} onChange={setPin} label="PIN" /> : null}
        <Hint>{`Balance ${usd(d.balance_cents)}.`}</Hint>
        <Button title={`Buy ${t.name} · ${usd(t.price_cents)} from my balance`} busy={busy} confirm={{ title: `Buy ${t.name} for ${usd(t.price_cents)}?`, body: `It comes off your card balance of ${usd(d.balance_cents)} at once.`, yes: 'Buy' }} onPress={() => run(() => acct.act('tier_buy', { tier: t.key, ...(num ? { number: Number(num) } : {}), ...(pin ? { pin } : {}) }).finally(() => setPin('')))} />
        <Button title="Pay with crypto instead" kind="quiet" onPress={() => nav.push('AccountTopup', { purpose: `tier_${t.key}` })} />
        <Hint>{`The ${d.fee_bps / 100}% funding fee applies and is shown first.`}</Hint>
        {note}</> : null}
    </Card>
  );
}
