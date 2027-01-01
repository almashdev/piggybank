import { stop } from '@almash/kit/time';
import { useState } from 'react';
import { Linking } from 'react-native';
import { Button, Note, P, Row } from '../../ui/ui';
import { adminApi } from '../../admin-api';
import { today } from '../../account';
import { usd, when } from '../../admin-form';
import { pickFile, type Picked } from '../../attach';
import { addMonths, monthName } from '../../dates';
import { siteBase } from '../../session';
import { useGo } from '../staff/kit';
import { b64 } from './files';
import { Form, Page, Section, Tiles, rd } from './kit';

interface A { month: string; balances_cents: number; points_cents: number; held_cents: number; attested_by: string; has_file: boolean; published_at: string }
interface D { attestations: A[]; last: { at: string; balances_cents: number; points_cents: number; held_cents: number | null } | null; issuer_mode: string; notice_days: number; channel: string | null; subscribers: number; coming: Array<{ id: number; what: string; old: string | null; new: string | null; effective_at: string; announced: boolean; cancel: boolean }> }
const dollars = (c: number | null | undefined) => (c === null || c === undefined ? '' : (c / 100).toFixed(2));
const MB = 10;
/** The months that can be published: the one that just ended first, then a year back. */
const months = (): Array<[string, string]> => { const now = today().slice(0, 7); return Array.from({ length: 13 }, (_, i) => { const m = addMonths(now, -1 - i); return [m, monthName(m)]; }); };

/** A month with its document. A refusal keeps everything that was typed, the file too. */
function Publish({ d, reload }: { d: D; reload: () => void }) {
  const [file, setFile] = useState<Picked | null>(null), [bad, setBad] = useState('');
  const pick = async () => { setBad(''); const f = await pickFile(MB).catch(() => ({ error: 'The file could not be opened. Try again.' })); if (!f) return; if ('error' in f) setBad(f.error); else if (f.type !== 'application/pdf') setBad('Choose a PDF.'); else setFile(f); };
  const list = months();
  return <Form fields={[{ key: 'month', label: 'Month', kind: 'select', options: list, init: list[0]![0], required: true },
    { key: 'balances_usd', label: 'Cardholder balances (USD)', kind: 'digits', required: true, init: dollars(d.last?.balances_cents), hint: d.last ? `Filled in from the daily count of ${stop(when(d.last.at))} Use the last day of the month.` : undefined },
    { key: 'points_usd', label: 'Points owed (USD)', kind: 'digits', required: true, init: dollars(d.last?.points_cents) }, { key: 'held_usd', label: 'Held for cardholders (USD)', kind: 'digits', required: true, init: dollars(d.last?.held_cents), hint: 'The card issuer program account and our wallets together.' },
    { key: 'attested_by', label: 'Who checked the numbers', required: true, hint: 'PiggyBank finance, or the outside accountant.' }, { key: 'note', label: 'Note (public, optional)', kind: 'long' }]}
    call={async (p) => {
      const data = file ? await b64(file.uri).catch(() => '') : '';
      return file && !data ? { ok: false, code: 'bad_request', error: 'The file could not be read. Choose it again.' } : adminApi.post('/admin/transparency-upload', { ...p, ...(file ? { b64: data, file_name: file.name } : {}) });
    }} submit="Publish" done="Published. It is on the transparency page now." reset={false} onDone={() => { setFile(null); reload(); }}>
    <Button title={file ? 'Choose another PDF' : `Choose the document (PDF, up to ${MB} MB, optional)`} kind="quiet" onPress={pick} />
    {bad ? <Note kind="bad">{bad}</Note> : file ? <Note kind="ok">{`Ready to send: ${file.name || 'a PDF'}`}</Note> : null}
  </Form>;
}
// The monthly balance statement with its document, and the changes of terms ahead.
export function AdminTransparency() {
  const go = useGo();
  return <Page load={() => rd<D>('transparency')}
    blocks={(d, reload) => [
      { id: 'intro', node: <Section title="Transparency" hint="The monthly balance statement, changes of terms ahead, and who gets status updates."><Button title="Open the public page" kind="quiet" onPress={() => go('/transparency')} /></Section> },
      { id: 'tiles', node: <Tiles items={[{ k: 'Published', v: d.attestations.length }, { k: 'Changes ahead', v: d.coming.length }, { k: 'Status emails', v: d.subscribers }, { k: 'Telegram channel', v: d.channel ? `@${d.channel}` : 'Not set', warn: !d.channel }]} /> },
      ...(d.channel ? [] : [{ id: 'nochan', node: <P quiet>To post incidents to a public channel, make the bot an admin of it and set TELEGRAM_CHANNEL_ID on the server. The public page names the channel only when that works.</P> }]),
      { id: 'new', node: <Section title="Publish a month" hint={`The amounts and the document go on the public page at once. Saving the same month again replaces it.${d.issuer_mode !== 'live' ? ' The card service is not live, so the last count below is test data.' : ''}`}><Publish d={d} reload={reload} /></Section> },
      { id: 'pub-h', node: <Section title="Published" hint={d.attestations.length ? undefined : 'No month is published yet. The public page says so.'} /> },
      ...d.attestations.map((a) => ({ id: `a-${a.month}`, find: monthName(a.month), node: <Row title={monthName(a.month)} detail={`Balances ${usd(a.balances_cents)}, points ${usd(a.points_cents)}, held ${usd(a.held_cents)}. Checked by ${a.attested_by}.${a.has_file ? ' Press to open the document.' : ' No document.'}`} trailing={when(a.published_at)} onPress={a.has_file ? () => Linking.openURL(`${siteBase}/transparency/statement/${a.month.slice(0, 7)}`) : undefined} /> })),
      { id: 'coming', node: <Section title="Changes of terms ahead" hint={`A change of points, fees or tiers that is worse for cardholders waits ${d.notice_days} days. Everyone is told by email, bot and in their account, and it starts by itself.${d.coming.length ? '' : ' No change is waiting.'}`} /> },
      ...d.coming.map((c) => ({ id: `c-${c.id}`, find: c.what, node: <Section title={c.what} hint={`${c.old && c.new ? `${c.old} to ${c.new}, ` : ''}starts ${when(c.effective_at)}, cardholders told: ${c.announced ? 'yes' : 'going out'}`}>
        {c.cancel ? <Form fields={[]} name="terms_cancel" set={{ id: c.id }} submit="Cancel the change" done="Cancelled. The old value stays." onDone={reload} /> : <P quiet>This one is stopped in Cards, Tiers and rules.</P>}</Section> }))]} />;
}
