import { Share } from 'react-native';
import { Button, H2 } from '../../ui/ui';
import { acct } from '../../account-api';
import { day, type Invoice } from '../../account';
import { CopyLine, Hint, Kv, Page } from './parts';

// One invoice: who sold, who bought, price, discount, tax, total, what was paid and the transaction id. Share sends the
// text to print or save (the site prints from the browser).
const n = (v: string) => Number(v).toFixed(2);
export function AccountInvoicesItem({ id }: { id: string }) {
  return <Page title="Invoice" load={() => acct.invoice(id)} deps={[id]}>{(i) => <Body i={i} />}</Page>;
}
function Body({ i }: { i: Invoice }) {
  const rows: Array<[string, string]> = [['Sold by', `${i.seller}${i.legal_entity ? `\nPayment collected by ${i.legal_entity}` : ''}`], ['Sold to', i.buyer ?? 'You'], ['For', i.description], ['Price', `${n(i.price)} ${i.token}`],
    ...(Number(i.discount) > 0 ? [[`Discount${i.promo_code ? ` (${i.promo_code})` : ''}`, `-${n(i.discount)} ${i.token}`] as [string, string]] : []),
    ...(i.tax_label ? [[`${i.tax_label} ${Number(i.tax_rate)}%${i.tax_included ? ' (included in the price)' : ''}`, `${n(i.tax_amount)} ${i.token}`] as [string, string]] : []),
    ['Total', `${n(i.total)} ${i.token}`], ['Paid', /balance|point/i.test(i.network) ? `${n(i.paid)} ${i.token} from your ${i.network}` : `${i.paid} ${i.token} on ${i.network.toUpperCase()}\nThe last digits are the remainder that matched your payment to this order.`]];
  return (
    <>
      <H2>{i.number}</H2>
      <Hint>{`Issued ${day(i.issued_at)} · ${i.refunded_at ? `refunded ${day(i.refunded_at)}` : 'paid in full'}`}</Hint>
      <Kv rows={rows} />
      <CopyLine name="Invoice number" text={i.number} />
      {i.txid ? <CopyLine name="Transaction" text={i.txid} /> : null}
      <Button title="Share or print" kind="quiet" onPress={() => Share.share({ title: i.number, message: [`Invoice ${i.number}`, ...[...rows, ...(i.txid ? [['Transaction', i.txid] as [string, string]] : [])].map(([k, v]) => `${k}: ${v}`)].join('\n') })} />
    </>
  );
}
