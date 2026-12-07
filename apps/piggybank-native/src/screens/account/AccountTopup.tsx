import { useState } from 'react';
import { Share, Text, View } from 'react-native';
import { Button, Card, Empty, Field, H2, Note, P, Reveal, Row } from '@almash/kit/native-app/ui';
import { space, type, useTheme } from '@almash/kit/native-app/theme';
import { acct } from '../../account-api';
import { at, label, left, usd, type Funding, type Quote } from '../../account';
import { Choice, CopyButton, Hint, Kv, Page, Qr, Safety, Section, useNow, useRun } from './parts';

// Top up with crypto: pick a coin and network, get a quote (the rate is locked for 15 minutes), confirm, then send to the
// address. The rate comes from the server, never from the app. Also pays for a tier with crypto (purpose tier_*).
function QuoteBox({ q }: { q: Quote }) {
  const now = useNow();
  return (
    <Kv rows={[['You send', `${q.send} ${q.symbol} on ${q.network}`], ['Value', usd(q.gross_cents)], ['Funding fee', `${q.fee_bps / 100}% · -${usd(q.fee_cents)}`], ['Arrives on your card', usd(q.net_cents)],
      ['Rate', `1 ${q.symbol} = ${usd(Math.round(Number(q.rate) * 100))} from ${q.rate_source}`], ['Rate locked for', left(q.expires_at, now) ?? 'ran out: get a new quote']]} />
  );
}
export function AccountTopup({ purpose = 'topup' }: { purpose?: string }) {
  const p = purpose === 'tier_truffle' || purpose === 'tier_vault' ? purpose : 'topup';
  return <Page title="Top up with crypto" load={() => acct.funding()}>{(f, reload) => <Body f={f} reload={reload} purpose={p} />}</Page>;
}
function Body({ f, reload, purpose }: { f: Funding; reload: () => Promise<void>; purpose: string }) {
  const { c } = useTheme();
  const open = f.quotes.find((q) => q.status === 'open'), confirmed = f.quotes.find((q) => q.status === 'confirmed');
  const first = f.assets.find((a) => !a.maintenance)?.id ?? '';
  const [asset, setAsset] = useState(first);
  const [mode, setMode] = useState('target_usd');
  const [amount, setAmount] = useState('');
  const { busy, run, note } = useRun(reload);
  const a = f.assets.find((x) => x.id === confirmed?.asset);
  return (
    <>
      <P quiet>{`One fee: ${f.fee_bps / 100}% of each top-up, shown below before you send anything. No PiggyBank fees on spending, foreign purchases, declines, disputes or refunds. Your wallet pays its own network fee.`}</P>
      {confirmed?.address ? (
        <Reveal><Card>
          <H2>{`Send ${confirmed.send} ${confirmed.symbol}`}</H2>
          <QuoteBox q={confirmed} />
          <Note kind="warn">{confirmed.warning}</Note>
          <Qr text={confirmed.address} />
          <Text selectable style={{ color: c.text, fontSize: type.small }}>{confirmed.address}</Text>
          <View style={{ flexDirection: 'row', gap: space.s, flexWrap: 'wrap' }}><CopyButton text={confirmed.address} title="Copy address" /><CopyButton text={confirmed.send} title="Copy amount" />
            <Button title="Share" kind="quiet" onPress={() => Share.share({ message: confirmed.address ?? '' })} /></View>
          <Hint>{`We message you when it is seen and again when it lands. ${a?.eta ?? ''} is usual. Sent after the lock ran out? It is credited at the rate when it arrives, and we ask you first if the rate moved against you by more than 2%.`}</Hint>
          <Button title="Cancel this quote (only if you have not sent)" kind="quiet" busy={busy} onPress={() => run(() => acct.act('quote_cancel', { id: confirmed.id }))} />
        </Card></Reveal>
      ) : null}
      {open && !confirmed ? (
        <Reveal><Card>
          <H2>Your quote</H2>
          <QuoteBox q={open} />
          <Hint>Nothing is sent yet. Confirm to see the address.</Hint>
          <Button title={`Confirm · ${usd(open.net_cents)} to card`} busy={busy} onPress={() => run(() => acct.quoteConfirm(open.id))} />
        </Card></Reveal>
      ) : null}
      <Section title={purpose === 'topup' ? 'Get a quote' : `Pay for ${label(purpose.slice(5))} with crypto`}>
        {purpose !== 'topup' ? <Hint>{`The tier price arrives on your card and pays for the tier at once. The ${f.fee_bps / 100}% funding fee applies to crypto, as on every top-up, and is shown in the quote.`}</Hint> : null}
        <Text style={{ color: c.text2, fontSize: type.small }}>Coin and network</Text>
        <Choice value={asset} options={f.assets.map((x) => [x.id, `${x.symbol} on ${x.network_label}${x.maintenance ? ' (paused)' : ''}`] as [string, string])} onChange={(v) => { if (!f.assets.find((x) => x.id === v)?.maintenance) setAsset(v); }} />
        {asset ? <Hint>{`From ${f.assets.find((x) => x.id === asset)?.min ?? ''} ${f.assets.find((x) => x.id === asset)?.symbol ?? ''}`}</Hint> : null}
        {purpose === 'topup' ? <>
          <Choice value={mode} options={[['target_usd', 'Exact dollars on my card'], ['send_amount', 'Exact coin to send']]} onChange={setMode} />
          <Field label="Amount (dollars on the card, or coins to send)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="100" /></> : null}
        <Button title="Show my quote" busy={busy} disabled={!asset} onPress={() => run(() => acct.quote({ asset, mode: purpose === 'topup' ? mode : 'target_usd', amount, purpose }))} />
        {note}
      </Section>
      <Section title="Your top-ups">
        {f.deposits.length ? f.deposits.map((d) => (
          <View key={d.id}>
            <Row title={`${d.amount} ${d.symbol} on ${d.network}`} detail={`${at(d.at)} · ${d.status === 'confirming' || d.status === 'detected' ? `Confirming ${Math.min(d.confirmations, d.needed)}/${d.needed} · ${d.eta}` : d.status === 'held' ? 'On hold, safe. See Help and cases.' : d.status === 'dust' ? 'Below the minimum: waiting for more' : label(d.status)}`} trailing={d.net_cents ? `${usd(d.net_cents)} (fee ${usd(d.fee_cents)})` : ''} />
            {d.status === 'needs_ok' ? <View style={{ flexDirection: 'row', gap: space.s }}><Button title="Credit it" busy={busy} onPress={() => run(() => acct.act('deposit_accept', { id: d.id }))} /><Button title="Send it back" kind="quiet" busy={busy} onPress={() => run(() => acct.act('deposit_refund', { id: d.id }))} /></View> : null}
          </View>))
          : <Empty title="No top-ups yet" body="Pick a coin above: you see the exact amount that lands on your card before you send." />}
      </Section>
      <Safety />
    </>
  );
}
