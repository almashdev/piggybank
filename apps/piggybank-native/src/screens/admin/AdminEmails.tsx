import { Row } from '../../ui/ui';
import { adminApi } from '../../admin-api';
import { label, when } from '../../admin-form';
import { Page, Section, Status, Tiles, rd } from './kit';

interface E { rows: Array<{ id: string; code: string; category: string; status: string; attempts: number; provider: string | null; last_error: string | null; created_at: string; sent_at: string | null; to_masked: string }>; suppressed: number }
interface Cat { catalogue: Array<{ code: string; to: string; category: string; when: string }> }
export function AdminEmails() {
  return <Page load={async () => { const [e, c] = await Promise.all([rd<E>('emails'), adminApi.post<Cat>('/admin/emails')]); if (!e.ok) return e; if (!c.ok) return c; return { ok: true as const, data: { e: e.data, c: c.data.catalogue } }; }}
    blocks={({ e, c }) => [
      { id: 'intro', node: <Section title="Emails" hint="Every email the site sends and what happened to it. Addresses are masked." /> },
      { id: 'tiles', node: <Tiles items={[{ k: 'Waiting or retrying', v: e.rows.filter((r) => r.status === 'queued').length }, { k: 'Failed', v: e.rows.filter((r) => r.status === 'failed').length, warn: e.rows.some((r) => r.status === 'failed') }, { k: 'Suppressed addresses', v: e.suppressed }]} /> },
      { id: 'out-h', node: <Section title="Outbox" hint={e.rows.length ? undefined : 'No email has been queued yet.'} /> },
      ...e.rows.map((r) => ({ id: r.id, find: `${label(r.code)} ${r.to_masked} ${r.status}`, node: <Section title={label(r.code)} hint={`To ${r.to_masked}, queued ${when(r.created_at)}${r.provider ? `, by ${r.provider}` : ''}`}><Status s={r.status} />{r.last_error ? <Row title={r.last_error} /> : null}</Section> })),
      { id: 'cat-h', node: <Section title="Catalogue" /> },
      ...c.map((x) => ({ id: `c-${x.code}`, find: `${label(x.code)} ${x.to} ${x.when}`, node: <Row title={label(x.code)} detail={`Goes to ${x.to}. ${label(x.category)}. Sent when: ${x.when}`} /> }))]} />;
}
