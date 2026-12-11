import { adminApi } from '../../admin-api';
import type { FieldDef } from '../../admin-form';
import { Form, Page, Section } from './kit';

// The issuer simulator (Admin only, test issuer only, never in production): sends every event the card platform must handle,
// as signed webhooks through the real route, to one cardholder. Every run is in the audit log.
const KINDS: Array<[string, string]> = [['approve', 'A card payment (our rules decide)'], ['declines', 'One decline for each decline code'], ['clear', 'Settle the latest pending payment'], ['reverse', 'Release the latest pending payment'],
  ['refund', 'Refund the latest settled payment (amount below)'], ['cb_opened', 'Chargeback: opened'], ['cb_representment', 'Chargeback: merchant answered'], ['cb_won', 'Chargeback: won'], ['cb_lost', 'Chargeback: lost'],
  ['3ds', 'Online payment check (3DS) in the bot'], ['ship', 'Card shipped'], ['deliver', 'Card delivered'], ['activate', 'Card activated'], ['issuer_freeze', 'Issuer freezes the card'], ['issuer_unfreeze', 'Issuer unfreezes the card'],
  ['fee', 'Issuer charges a fee'], ['out_of_order', 'Out of order: clearing before its authorization'], ['replay', 'Replay the last webhook'], ['deposit', 'A crypto deposit to their address']];
export function AdminCardsSimulator() {
  return <Page load={() => adminApi.post<{ on: boolean; holders: Array<{ id: string; name: string }> }>('/admin/cards/simulator')} blocks={(d) => [
    { id: 'intro', node: <Section title="Issuer simulator" hint="Sends every event the card platform must handle, as signed webhooks through the real route, to one cardholder. Test issuer only; every run is in the audit log." /> },
    d.on ? { id: 'form', node: <Section title="Send an event"><Form call={(p) => adminApi.post('/admin/cards/simulate', p)} submit="Send" reset={false} done="Sent." fields={[
      { key: 'holder', label: 'Cardholder', kind: 'select', options: d.holders.map((h) => [h.id, h.name] as [string, string]), required: true },
      { key: 'kind', label: 'Event', kind: 'select', options: KINDS, required: true, init: 'approve' },
      { key: 'usd', label: 'Amount (USD)', kind: 'digits', init: '42.18' }, { key: 'mcc', label: 'Merchant category (MCC)', kind: 'digits', init: '5812' }, { key: 'merchant', label: 'Merchant', init: 'TEST CAFE' },
      { key: 'channel', label: 'Channel', kind: 'select', options: [['online', 'Online'], ['pos', 'In store'], ['contactless', 'Contactless'], ['atm', 'ATM']], init: 'online' },
      { key: 'asset', label: 'Deposit only: asset', init: 'usdt-trc20' }, { key: 'coins', label: 'Deposit only: coins sent', kind: 'digits', init: '104.17' },
      { key: 'from', label: 'Deposit only: sending wallet (optional; TESTFLAG... is a mixer to the test screener)' }, { key: 'screening', label: 'Deposit only: screening result', kind: 'select', options: [['clear', 'Clear'], ['review', 'Flagged for review']], init: 'clear' }] satisfies FieldDef[]} /></Section> }
      : { id: 'off', node: <Section title="The simulator is off" hint="It works only with the test issuer on staging or a developer machine, and never in production." /> }]} />;
}
