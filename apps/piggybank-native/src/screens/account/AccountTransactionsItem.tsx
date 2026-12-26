import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Dot, Field, H2, P, Sheet } from '../../ui/ui';
import { useTheme } from '../../ui/theme';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { REASONS, at, canAllowOnce, day, future, label, pinOk, txState, usd, type TxJson } from '../../account';
import { Choice, Hint, Kv, Page, PinField, Safety, useRun } from './parts';
import { Acts, useReadOnly } from '../../ui/readonly';

// One payment: the facts, why it was declined and the fix, and the actions the site has: block the merchant, "not me",
// dispute (free, with a deadline) and ask support.
export function AccountTransactionsItem({ id }: { id: string }) {
  return <Page title="Payment" load={() => acct.tx(id)} deps={[id]}>{(t, reload) => (t ? <Body t={t} reload={reload} /> : <Hint>That payment was not found.</Hint>)}</Page>;
}
function Body({ t, reload }: { t: TxJson; reload: () => Promise<void> }) {
  const ro = useReadOnly();
  const nav = useNav();
  const { c } = useTheme();
  const st = txState(t);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [once, setOnce] = useState(false);
  const [pin, setPin] = useState('');
  const { busy, run, note, setMsg } = useRun(async () => { setOnce(false); await reload(); });
  const canDispute = t.kind === 'purchase' && t.status === 'settled' && !t.dispute && future(t.dispute_until);
  return (
    <>
      <View style={{ alignItems: 'center', gap: 6 }}><Dot letter={t.merchant} /><H2>{t.merchant}</H2>
        <Text style={{ color: st.tone === 'bad' ? c.text2 : c.text, fontSize: 34, fontWeight: '800', textDecorationLine: st.tone === 'bad' ? 'line-through' : 'none' }}>{usd(t.amount_cents)}</Text><Text style={{ color: st.tone ? c[st.tone] : c.text2, fontSize: 16, fontWeight: '700' }}>{st.text}</Text></View>
      <Kv rows={[['When', at(t.at)], ...(t.settled_at ? [['Settled', at(t.settled_at)] as [string, string]] : []), ['Card', t.card ?? ''], ['Kind of shop', t.category],
        ...(t.refunded_cents > 0 ? [['Refunded', usd(t.refunded_cents)] as [string, string]] : []), ...(t.points > 0 ? [['Points', String(t.points)] as [string, string]] : [])]} />
      {t.decline ? <Card><H2>Why it was declined</H2><P>{t.decline.reason}</P><P>Fix: {t.decline.fix}</P>
        {t.decline.action === 'fraud' ? <Button title="It was me" busy={busy} onPress={() => run(() => acct.act('fraud_ok', { tx: t.id }))} /> : null}
        {!ro && canAllowOnce(t) ? <Button title="Allow it once" onPress={() => { setMsg(null); setPin(''); setOnce(true); }} /> : null}
        {t.decline.action === 'topup' ? <Button title="Top up" onPress={() => nav.push('AccountTopup')} /> : null}
        {['blocks', 'limits', 'unfreeze'].includes(t.decline.action) ? <Button title="Open the card" kind="quiet" onPress={() => nav.push('AccountCards', t.card_id ? { focus: t.card_id } : {})} /> : null}
        {once ? null : note}</Card> : null}
      {t.dispute ? <><P>Dispute: {label(t.dispute.status)}.</P><Button title="Follow it" kind="quiet" onPress={() => nav.push('AccountCases')} /></> : null}
      {t.merchant_blocked ? <Button title={`Unblock ${t.merchant}`} kind="quiet" busy={busy} onPress={() => run(() => acct.act('merchant_block', { tx: t.id, on: false }))} /> : t.merchant_id && t.kind === 'purchase' ? <Button title="Block this shop" kind="quiet" busy={busy} confirm={{ title: `Block ${t.merchant}?`, body: 'Its next payment is declined. You can allow it again under Cards.', yes: 'Block' }} onPress={() => run(() => acct.act('merchant_block', { tx: t.id, on: true }))} /> : null}
      {t.status === 'pending' ? <Button title="Not me: freeze the card" kind="quiet" busy={busy} onPress={() => run(() => acct.act('not_me', { tx: t.id }))} /> : null}
      {canDispute ? (
        <Acts><Card>
          <H2>Dispute this payment</H2>
          <Hint>Disputes are free, always. The money comes back only if the dispute is won; there is no credit while it is open. You have until {day(t.dispute_until)}.</Hint>
          <Choice value={reason} options={REASONS} onChange={setReason} />
          <Field label="Details (dates, order number, what the merchant said)" value={details} onChangeText={setDetails} multiline maxLength={4000} style={{ minHeight: 90, textAlignVertical: 'top' }} />
          <Hint>"I did not make this payment" also freezes the card at once. You can get a new card in Cards.</Hint>
          <Button title={reason ? 'Send the dispute' : 'Choose what happened first'} disabled={!reason} busy={busy} onPress={() => run(() => acct.act('dispute_open', { tx: t.id, reason, details }))} />
        </Card></Acts>
      ) : null}
      <Button title="Ask support about this payment" kind="quiet" busy={busy} onPress={() => run(() => acct.act('support_open', { tx: t.id, body: 'Please help with this payment.' }))} />
      {t.decline ? null : note}
      <Safety />
      <Sheet open={once} onClose={() => setOnce(false)} title="Allow it once">
        <P>{`One payment at ${t.merchant}, up to ${usd(Math.abs(t.amount_cents))}, in the next 10 minutes. Your settings stay as they are.`}</P>
        <PinField value={pin} onChange={setPin} />
        <Button title="Allow it once" busy={busy} disabled={!pinOk(pin)} onPress={() => run(() => acct.act('allow_once', { tx: t.id, pin }).finally(() => setPin('')))} />
        {note}
      </Sheet>
    </>
  );
}
