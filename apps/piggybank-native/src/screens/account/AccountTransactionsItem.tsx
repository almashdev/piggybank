import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Dot, Field, H2, P } from '../../ui/ui';
import { useTheme } from '../../ui/theme';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { REASONS, at, day, future, label, txState, usd, type TxJson } from '../../account';
import { Choice, Hint, Kv, Page, Safety, useRun } from './parts';

// One payment: the facts, why it was declined and the fix, and the actions the site has: block the merchant, "not me",
// dispute (free, with a deadline) and ask support.
export function AccountTransactionsItem({ id }: { id: string }) {
  return <Page title="Payment" load={() => acct.tx(id)} deps={[id]}>{(t, reload) => (t ? <Body t={t} reload={reload} /> : <Hint>That payment was not found.</Hint>)}</Page>;
}
function Body({ t, reload }: { t: TxJson; reload: () => Promise<void> }) {
  const nav = useNav();
  const { c } = useTheme();
  const st = txState(t);
  const [reason, setReason] = useState('not_me');
  const [details, setDetails] = useState('');
  const { busy, run, note } = useRun(reload);
  const canDispute = t.kind === 'purchase' && t.status === 'settled' && !t.dispute && future(t.dispute_until);
  return (
    <>
      <View style={{ alignItems: 'center', gap: 6 }}><Dot letter={t.merchant} /><H2>{t.merchant}</H2>
        <Text style={{ color: st.tone === 'bad' ? c.text2 : c.text, fontSize: 34, fontWeight: '800', textDecorationLine: st.tone === 'bad' ? 'line-through' : 'none' }}>{usd(t.amount_cents)}</Text><Text style={{ color: st.tone ? c[st.tone] : c.text2, fontSize: 16, fontWeight: '700' }}>{st.text}</Text></View>
      <Kv rows={[['When', at(t.at)], ...(t.settled_at ? [['Settled', at(t.settled_at)] as [string, string]] : []), ['Card', t.card ?? ''], ['Category', `${t.category}${t.mcc ? ` (MCC ${t.mcc})` : ''}`],
        ...(t.refunded_cents > 0 ? [['Refunded', usd(t.refunded_cents)] as [string, string]] : []), ['Points', String(t.points)]]} />
      {t.decline ? <Card><H2>Why it was declined</H2><P>{t.decline.reason}</P><P>Fix: {t.decline.fix}</P>
        {t.decline.action === 'topup' ? <Button title="Top up" onPress={() => nav.push('AccountTopup')} /> : null}
        {['blocks', 'limits', 'unfreeze'].includes(t.decline.action) ? <Button title="Open cards" kind="quiet" onPress={() => nav.push('AccountCards')} /> : null}</Card> : null}
      {t.dispute ? <><P>Dispute: {label(t.dispute.status)}.</P><Button title="Follow it" kind="quiet" onPress={() => nav.push('AccountCases')} /></> : null}
      {t.merchant_id ? <Button title="Block this merchant" kind="quiet" busy={busy} confirm={{ title: `Block ${t.merchant}?`, body: 'Its next payment is declined. You can allow it again under Cards.', yes: 'Block' }} onPress={() => run(() => acct.act('merchant_block', { tx: t.id }))} /> : null}
      {t.status === 'pending' ? <Button title="Not me: freeze the card" kind="quiet" busy={busy} onPress={() => run(() => acct.act('not_me', { tx: t.id }))} /> : null}
      {canDispute ? (
        <Card>
          <H2>Dispute this payment</H2>
          <Hint>Disputes are free, always. The money comes back only if the dispute is won; there is no credit while it is open. You have until {day(t.dispute_until)}.</Hint>
          <Choice value={reason} options={REASONS} onChange={setReason} />
          <Field label="Details (dates, order number, what the merchant said)" value={details} onChangeText={setDetails} multiline maxLength={4000} style={{ minHeight: 90, textAlignVertical: 'top' }} />
          <Hint>"I did not make this payment" also freezes the card at once. You can get a new card in Cards.</Hint>
          <Button title="Send the dispute" busy={busy} onPress={() => run(() => acct.act('dispute_open', { tx: t.id, reason, details }))} />
        </Card>
      ) : null}
      <Button title="Ask support about this payment" kind="quiet" busy={busy} onPress={() => run(() => acct.act('support_open', { tx: t.id, body: 'Please help with this payment.' }))} />
      {note}
      <Safety />
    </>
  );
}
