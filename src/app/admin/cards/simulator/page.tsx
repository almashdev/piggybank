import { ActionForm } from '@/components/client';
import { Head } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { simulateAction } from '@/server/actions/card-admin';
import { simulator } from '@/server/card';

export const metadata = { title: 'Issuer simulator' };
const KINDS: Array<[string, string]> = [['approve', 'A card payment (our rules decide)'], ['declines', 'One decline for each decline code'], ['clear', 'Settle the latest pending payment'], ['reverse', 'Release the latest pending payment'],
  ['refund', 'Refund the latest settled payment (amount below)'], ['cb_opened', 'Chargeback: opened'], ['cb_representment', 'Chargeback: merchant answered'], ['cb_won', 'Chargeback: won'], ['cb_lost', 'Chargeback: lost'],
  ['3ds', 'Online payment check (3DS) in the bot'], ['ship', 'Card shipped'], ['deliver', 'Card delivered'], ['activate', 'Card activated'], ['issuer_freeze', 'Issuer freezes the card'], ['issuer_unfreeze', 'Issuer unfreezes the card'],
  ['fee', 'Issuer charges a fee'], ['out_of_order', 'Out of order: clearing before its authorization'], ['replay', 'Replay the last webhook'], ['deposit', 'A crypto deposit to their address']];
export default async function Page() {
  const [sim, o] = await Promise.all([simulator(), read<{ holders_list: Array<{ id: string; name: string }> }>('admin', 'card_overview', {})]);
  return (<>
    <Head title="Issuer simulator" purpose="Sends every card event to one cardholder, as signed webhooks. Test issuer only." more="The events go through the real route, and every run is in the audit log." />
    {!sim ? <p className="alert is-info">The simulator is off: it works only with the test issuer on staging or a developer machine, and never in production.</p> : <section className="panel">
      <ActionForm action={simulateAction} submit="Send">
        <label className="label" htmlFor="holder">Cardholder</label><select className="input" id="holder" name="holder" required>{o.holders_list.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
        <label className="label" htmlFor="kind">Event</label><select className="input" id="kind" name="kind" required>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label className="label" htmlFor="usd">Amount (USD)</label><input className="input" id="usd" name="usd" inputMode="decimal" defaultValue="42.18" />
        <label className="label" htmlFor="mcc">Merchant category (MCC)</label><input className="input" id="mcc" name="mcc" inputMode="numeric" defaultValue="5812" />
        <label className="label" htmlFor="merchant">Merchant</label><input className="input" id="merchant" name="merchant" defaultValue="TEST CAFE" maxLength={60} />
        <label className="label" htmlFor="channel">Channel</label><select className="input" id="channel" name="channel"><option value="online">Online</option><option value="pos">In store</option><option value="contactless">Contactless</option><option value="atm">ATM</option></select>
        <fieldset className="stack"><legend>Deposit only</legend>
          <label className="label" htmlFor="asset">Asset</label><input className="input" id="asset" name="asset" defaultValue="usdt-trc20" />
          <label className="label" htmlFor="coins">Coins sent</label><input className="input" id="coins" name="coins" inputMode="decimal" defaultValue="104.17" />
          <label className="label" htmlFor="from">Sending wallet (optional; TESTFLAG... is a mixer to the test screener)</label><input className="input" id="from" name="from" maxLength={100} />
          <label className="label" htmlFor="screening">Screening result</label><select className="input" id="screening" name="screening"><option value="clear">Clear</option><option value="review">Flagged for review</option></select></fieldset>
      </ActionForm>
      <p className="hint">CLI: scripts/issuer-sim.mjs signs the same webhooks with ISSUER_WEBHOOK_SECRET for a running test server.</p></section>}
  </>);
}
