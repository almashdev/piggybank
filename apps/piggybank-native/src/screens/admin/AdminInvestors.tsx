import { useState } from 'react';
import { Button, Note } from '../../ui/ui';
import { Linking } from 'react-native';
import { adminApi } from '../../admin-api';
import { niceDate } from '../../dates';
import type { FieldDef } from '../../admin-form';
import { Act, Form, Page, Section, Status } from './kit';
import { pickPdf } from './files';

// Admin > Investors: the Documents library with its versions, and the people let into the investor portal. Admins only.
interface Ver { id: string; version: number; file_kind: 'pdf' | 'link'; note: string | null; created_at: string; uploaded_by: string | null }
interface Item { id: string; title: string; version: number; updated_on: string; archived?: boolean; history?: Ver[] }
interface D { library: { kinds: Array<{ key: string; label: string; items: Item[] }> }; investors: Array<{ id: string; name: string; email: string; status: 'active' | 'paused' | 'ended'; last_seen_at: string | null }> }
const post = (path: string, p: Record<string, unknown>) => adminApi.post<{ message: string }>(path, p);
const day = (s: string | null) => (s ? niceDate(s) : '');

/** Add a document or a new version: a pasted https link, or a PDF from the phone's files. */
function DocForm({ item, kinds, reload }: { item?: Item; kinds: Array<{ key: string; label: string }>; reload: () => void }) {
  const [pdf, setPdf] = useState<string | null>(null);
  const fields: FieldDef[] = [
    ...(item ? [] : [{ key: 'kind', label: 'Section', kind: 'select', options: [...kinds.map((k) => [k.key, k.label] as [string, string]), ['_new', 'A new section']], init: kinds[0]?.key ?? '_new', required: true } as FieldDef,
      { key: 'kind_label', label: 'New section name (only for a new section)' } as FieldDef, { key: 'title', label: 'Title', required: true } as FieldDef]),
    { key: 'link_url', label: 'Or a link to the deck (https)', hint: 'Choose a PDF below, or paste a link here.', kind: 'url' }, { key: 'note', label: 'What changed (optional)' }];
  return <Form fields={fields} call={(p) => post('/admin/investors/document', { ...p, ...(item ? { item: item.id } : {}), ...(pdf ? { b64: pdf } : {}) })} submit={item ? `Add version ${item.version + 1}` : 'Add the document'} done="Saved. Investors are told." onDone={() => { setPdf(null); reload(); }}>
    <Button title={pdf ? 'PDF chosen. Choose another' : 'Choose a PDF (under 20 MB)'} kind="quiet" onPress={async () => { try { setPdf(await pickPdf()); } catch { setPdf(null); } }} />
    {pdf ? <Note kind="ok">A PDF is ready to send.</Note> : null}
  </Form>;
}
export function AdminInvestors() {
  return <Page load={() => adminApi.post<D>('/admin/investors')} empty={{ title: 'Nothing yet' }}
    create={{ title: 'Add an investor', render: (close) => <Form fields={[{ key: 'name', label: 'Name', required: true }, { key: 'email', label: 'Email', kind: 'email', required: true }, { key: 'note', label: 'Note (optional, staff only)' }]} call={(p) => post('/admin/investors/save', p)} submit="Add and send the portal link" done="The investor was added and sent a sign-in link." onDone={close} /> }}
    blocks={(d, reload) => [
      { id: 'intro', node: <Section title="Investors" hint="A replacement is a new version: every earlier one stays here. Every active investor is emailed once per version." /> },
      { id: 'docs-h', node: <Section title="Documents" /> },
      ...d.library.kinds.flatMap((k) => [
        { id: `k-${k.key}`, find: k.label, node: <Section title={k.label} hint={k.items.length ? undefined : 'Nothing in this section yet.'} /> },
        ...k.items.map((i) => ({ id: i.id, find: `${i.title} ${k.label}`, node: (
          <Section title={`${i.title}${i.archived ? ' (hidden)' : ''}`} hint={`Version ${i.version}, updated ${day(i.updated_on)}`}>
            <Act title={i.archived ? 'Show to investors' : 'Hide from investors'} call={() => post('/admin/investors/archive', { item: i.id, archived: i.archived ? 'false' : 'true' })} done={i.archived ? 'Shown to investors again.' : 'Hidden from investors.'} onDone={reload} />
            <DocForm item={i} kinds={d.library.kinds} reload={reload} />
            {(i.history ?? []).map((h) => <Act key={h.id} title={`Open version ${h.version}, ${day(h.created_at)}${h.uploaded_by ? `, ${h.uploaded_by}` : ''}${h.note ? `: ${h.note}` : ''}`} call={() => adminApi.post<{ url: string }>('/admin/investors/version-link', { id: h.id })} done="Opened." onDone={(r) => Linking.openURL((r as { url: string }).url)} />)}
          </Section>) }))]),
      { id: 'add-doc', node: <Section title="Add a document"><DocForm kinds={d.library.kinds} reload={reload} /></Section> },
      { id: 'people-h', node: <Section title="People" hint="An investor signs in with a one-time link emailed to them. Pausing or ending an investor signs them out at once." /> },
      ...d.investors.map((v) => ({ id: `v-${v.id}`, find: `${v.name} ${v.email}`, node: (
        <Section title={v.name} hint={`${v.email}, ${v.last_seen_at ? `last seen ${day(v.last_seen_at)}` : 'not signed in yet'}`}>
          <Status s={v.status} />
          {v.status === 'active' ? <Act title="Send sign-in link" call={() => post('/admin/investors/send-link', { id: v.id, name: v.name })} done="Sign-in link sent." onDone={reload} /> : null}
          <Act title={v.status === 'active' ? 'Pause' : 'Let in again'} call={() => post('/admin/investors/save', { id: v.id, status: v.status === 'active' ? 'paused' : 'active' })} done="Saved." confirm={v.status === 'active' ? `Pause ${v.name}? They are signed out at once.` : undefined} onDone={reload} />
        </Section>) }))]} />;
}
