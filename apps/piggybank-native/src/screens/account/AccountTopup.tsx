import { useEffect, useMemo, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { Button, Card, Dot, Empty, Field, H2, Note, P, Reveal, Row } from '../../ui/ui';
import { space, type, useTheme } from '../../ui/theme';
import { acct } from '../../account-api';
import { useFocused } from '../../load';
import { canBuyTier } from '../../flags';
import { afterFee, at, grossFor, label, left, usd, type Asset, type Dep, type Funding, type Quote } from '../../account';
import { Bar, Choice, CopyLine, Hint, Kv, Page, Qr, Safety, Section, useNow, useRun } from './parts';

// Top up with crypto in three steps: the coin and its network, the amount with the fee worked out as you type, then the exact
// amount and address to send to, with the network's confirmations counted live. The rate is locked for 15 minutes and comes
// from the server, never from the app. Also pays for a tier with crypto (purpose tier_*), where the build allows it.
function QuoteBox({ q }: { q: Quote }) {
  const now = useNow();
  return (
    <Kv total rows={[['You send', `${q.send} ${q.symbol}`], ['Network', q.network], ['Value', usd(q.gross_cents)], [`Fee, ${q.fee_bps / 100}%`, `-${usd(q.fee_cents)}`],
      ['Rate', `1 ${q.symbol} = ${usd(Math.round(Number(q.rate) * 100))}`], ['Rate locked for', left(q.expires_at, now) ?? 'ran out: get a new quote'], ['Lands on your card', usd(q.net_cents)]]} />
  );
}
function Steps({ at: n }: { at: 1 | 2 | 3 }) {
  const { c } = useTheme();
  return (
    <View accessible accessibilityLabel={`Step ${n} of 3`} style={{ flexDirection: 'row', gap: space.s }}>
      {['Coin', 'Amount', 'Send'].map((t, i) => <View key={t} style={{ flex: 1, gap: 4 }}><View style={{ height: 5, borderRadius: 3, backgroundColor: i < n ? c.ink : c.surface }} /><Text style={{ color: i < n ? c.text : c.text2, fontSize: type.small, fontWeight: i === n - 1 ? '800' : '500' }}>{t}</Text></View>)}
    </View>
  );
}
const moving = (d: Dep) => d.status === 'confirming' || d.status === 'detected';

export function AccountTopup({ purpose = 'topup', number }: { purpose?: string; number?: string }) {
  const p = canBuyTier && (purpose === 'tier_truffle' || purpose === 'tier_vault') ? purpose : 'topup';
  return <Page title="Top up" keep="funding" load={() => acct.funding()}>{(f, reload) => <Body f={f} reload={reload} purpose={p} number={number} />}</Page>;
}
function Body({ f, reload, purpose, number }: { f: Funding; reload: () => Promise<void>; purpose: string; number?: string }) {
  const on = useFocused();
  const { busy, run, note } = useRun(reload);
  const open = f.quotes.find((q) => q.status === 'open'), confirmed = f.quotes.find((q) => q.status === 'confirmed');
  // while something is on its way, ask again every 15 seconds, so the count moves by itself
  const watch = on && (!!confirmed || f.deposits.some(moving));
  useEffect(() => { if (!watch) return; const t = setInterval(() => { void reload(); }, 15_000); return () => clearInterval(t); }, [watch, reload]);
  return (
    <>
      <Hint>{`One fee: ${f.fee_bps / 100}% of each top-up, shown before you send anything. Your wallet pays its own network fee.`}</Hint>
      {f.deposits.filter(moving).map((d) => <Card key={d.id}><H2>{`${d.amount} ${d.symbol} is on its way`}</H2><Bar value={Math.min(d.confirmations, d.needed)} max={d.needed} text={`Confirming ${Math.min(d.confirmations, d.needed)} of ${d.needed}. Usual time: ${d.eta}.`} /></Card>)}
      {confirmed?.address ? <Send q={confirmed} eta={f.assets.find((x) => x.id === confirmed.asset)?.eta} busy={busy} cancel={() => run(() => acct.act('quote_cancel', { id: confirmed.id }))} note={note} />
        : open ? <Reveal><Card><Steps at={2} /><H2>Your quote</H2><QuoteBox q={open} /><Hint>Nothing is sent yet. Confirm to see the address.</Hint>
          <Button title={`Confirm, ${usd(open.net_cents)} to card`} busy={busy} onPress={() => run(() => acct.quoteConfirm(open.id), 'Confirmed. The address is below.')} />
          <Button title="Change the coin or the amount" kind="quiet" busy={busy} onPress={() => run(() => acct.act('quote_cancel', { id: open.id }), 'Choose again.')} />{note}</Card></Reveal>
        : <Ask f={f} purpose={purpose} number={number} reload={reload} />}
      <Section title="Your top-ups">
        {f.deposits.filter((d) => !moving(d)).map((d) => (
          <View key={d.id}>
            <Row title={d.net_cents ? usd(d.net_cents) : `${d.amount} ${d.symbol}`} lead={<Dot icon="coin" />} detail={`${d.amount} ${d.symbol} on ${d.network} · ${at(d.at)}${d.fee_cents ? ` · fee ${usd(d.fee_cents)}` : ''}`}
              state={d.status === 'held' ? 'On hold, safe' : d.status === 'dust' ? 'Below the minimum' : label(d.status)} tone={d.status === 'credited' ? 'ok' : d.status === 'held' || d.status === 'needs_ok' || d.status === 'dust' ? 'warn' : undefined} />
            {d.status === 'needs_ok' ? <View style={{ gap: space.s, paddingVertical: space.s }}><Hint>The rate moved before it arrived. Credit it at the rate of its arrival, or have it sent back.</Hint><Button title="Credit it" busy={busy} onPress={() => run(() => acct.act('deposit_accept', { id: d.id }))} /><Button title="Send it back" kind="quiet" busy={busy} onPress={() => run(() => acct.act('deposit_refund', { id: d.id }))} /></View> : null}
          </View>))}
        {f.deposits.length ? null : <Empty title="No top-ups yet" body="Pick a coin above: you see the exact amount that lands on your card before you send." />}
      </Section>
      <Safety />
    </>
  );
}

function Ask({ f, purpose, number, reload }: { f: Funding; purpose: string; number?: string; reload: () => Promise<void> }) {
  const { c } = useTheme();
  const last = f.deposits[0];
  // one row per coin, the one used last first; the networks of a coin open under it
  const coins = useMemo(() => {
    const m = new Map<string, Asset[]>();
    for (const a of f.assets) m.set(a.symbol, [...(m.get(a.symbol) ?? []), a]);
    return [...m.entries()].sort(([a], [b]) => Number(b === last?.symbol) - Number(a === last?.symbol));
  }, [f.assets, last?.symbol]);
  const [symbol, setSymbol] = useState<string | null>(null);
  const [asset, setAsset] = useState<Asset | null>(null);
  const [mode, setMode] = useState('target_usd');
  const [amount, setAmount] = useState('');
  const { busy, run, note, setMsg } = useRun(reload);
  const tier = purpose !== 'topup';
  const n = Number(amount.replace(',', '.'));
  if (!asset) return (
    <Section title={tier ? `Pay for ${label(purpose.slice(5))} with crypto` : 'Which coin do you send?'}>
      <Steps at={1} />
      {coins.map(([sym, list]) => { const free = list.filter((a) => !a.maintenance), many = list.length > 1, isOpen = symbol === sym; return (
        <View key={sym}>
          <Row title={sym} lead={<Dot letter={sym} />} detail={!free.length ? 'Paused right now' : many ? `${list.length} networks` : `on ${list[0]!.network_label} · from ${list[0]!.min} ${sym}`} trailing={sym === last?.symbol ? 'Used last' : undefined} onPress={() => { if (!free.length) setMsg({ kind: 'bad', text: list[0]!.maintenance || `${sym} is paused right now. Pick another coin.` }); else if (many) setSymbol(isOpen ? null : sym); else setAsset(list[0]!); }} />
          {many && isOpen ? <View style={{ gap: space.s, paddingVertical: space.m }}><Hint>On which network? Send only on the one you choose.</Hint><Choice value="" options={list.map((a) => [a.id, `${a.network_label}${a.maintenance ? ' (paused)' : ''}, from ${a.min}`] as [string, string])} onChange={(id) => { const a = list.find((x) => x.id === id); if (a && !a.maintenance) setAsset(a); else setMsg({ kind: 'bad', text: 'That network is paused right now. Pick another one.' }); }} /></View> : null}
        </View>); })}
      {coins.length ? null : <Empty title="Top-ups are paused" body="We are working on it. Your balance and cards work as usual." />}
      {note}
    </Section>
  );
  const send = () => {
    if (!tier) {
      if (!Number.isFinite(n) || n <= 0) { setMsg({ kind: 'bad', text: 'Enter an amount.' }); return; }
      if (mode === 'send_amount' && n < Number(asset.min)) { setMsg({ kind: 'bad', text: `The smallest top-up is ${asset.min} ${asset.symbol} on ${asset.network_label}.` }); return; }
    }
    return run(() => acct.quote({ asset: asset.id, mode: tier ? 'target_usd' : mode, amount: tier ? '' : String(n), purpose, ...(number ? { number } : {}) }), 'Here is your quote.');
  };
  const est = tier || !(n > 0) ? null : mode === 'target_usd' ? `You send about ${usd(grossFor(n, f.fee_bps))} in ${asset.symbol}. ${usd(Math.round(n * 100))} lands on your card, and the ${f.fee_bps / 100}% fee is about ${usd(grossFor(n, f.fee_bps) - Math.round(n * 100))}.` : ['USDT', 'USDC', 'DAI'].includes(asset.symbol) ? `About ${usd(afterFee(n, f.fee_bps))} lands on your card after the ${f.fee_bps / 100}% fee.` : `The quote shows the dollars at the locked rate, after the ${f.fee_bps / 100}% fee.`;
  return (
    <Section title={tier ? `Pay for ${label(purpose.slice(5))}` : 'How much?'}>
      <Steps at={2} />
      <Row title={asset.symbol} lead={<Dot letter={asset.symbol} />} detail={`on ${asset.network_label} · from ${asset.min} ${asset.symbol}`} trailing="Change" onPress={() => setAsset(null)} />
      {tier ? <Hint>{`The tier price arrives on your card and pays for the tier at once. The ${f.fee_bps / 100}% funding fee applies, as on every top-up.`}</Hint> : <>
        <Choice value={mode} options={[['target_usd', 'Dollars on my card'], ['send_amount', `${asset.symbol} to send`]]} onChange={setMode} />
        <Field label={mode === 'target_usd' ? 'Dollars on the card' : `${asset.symbol} to send`} value={amount} onChangeText={(t) => setAmount(t.replace(/[^0-9.,]/g, ''))} keyboardType="decimal-pad" placeholder={mode === 'target_usd' ? '100' : asset.min} maxLength={16} style={{ fontSize: 30, fontWeight: '800', minHeight: 68 }} returnKeyType="done" onSubmitEditing={send} />
        {mode === 'target_usd' ? <Choice value={amount} options={['25', '50', '100', '250'].map((x) => [x, `$${x}`] as [string, string])} onChange={setAmount} /> : null}
        {est ? <Text accessibilityLiveRegion="polite" style={{ color: c.text, fontSize: type.body, lineHeight: 23 }}>{est}</Text> : null}</>}
      <Button title="Show my quote" busy={busy} onPress={send} />
      {note}
    </Section>
  );
}

function Send({ q, eta, busy, cancel, note }: { q: Quote; eta?: string; busy: boolean; cancel: () => Promise<unknown>; note: React.ReactNode }) {
  return (
    <Reveal><Card>
      <Steps at={3} />
      <H2>{`Send ${q.send} ${q.symbol}`}</H2>
      <Note kind="warn">{q.warning}</Note>
      <Qr text={q.address!} />
      <CopyLine name={`${q.symbol} address on ${q.network}`} text={q.address!} />
      <CopyLine name="Amount to send" text={q.send} />
      <Button title="Share the address" kind="quiet" onPress={() => Share.share({ message: q.address! })} />
      <QuoteBox q={q} />
      <P quiet>{`This page counts the confirmations by itself, and we message you when it lands.${eta ? ` Usual time: ${eta}.` : ''} Sent after the lock ran out? It is credited at the rate of its arrival, and we ask you first if the rate moved against you by more than 2%.`}</P>
      <Button title="Cancel this quote" kind="quiet" busy={busy} confirm={{ title: 'Cancel this quote?', body: 'Only cancel if you have not sent anything yet.', yes: 'Cancel the quote' }} onPress={cancel} />
      {note}
    </Card></Reveal>
  );
}
