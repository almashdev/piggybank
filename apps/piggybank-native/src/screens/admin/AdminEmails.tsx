import { Row } from '@almash/kit/native-app/ui';
import { adminApi } from '../../admin-api';
import { when } from '../../admin-form';
import { Page, Section, Status, Tiles, rd } from './kit';

interface E { rows: Array<{ id: string; code: string; category: string; status: string; attempts: number; provider: string | null; last_error: string | null; created_at: string; sent_at: string | null; to_masked: string }>; suppressed: number }
interface Cat { catalogue: Array<{ code: string; to: string; category: string; when: string }> }
export function AdminEmails() {
  return <Page load={async () => { const [e, c] = await Promise.all([rd<E>('emails'), adminApi.post<Cat>('/admin/emails')]); if (!e.ok) return e; if (!c.ok) return c; return { ok: true as const, data: { e: e.data, c: c.data.catalogue } }; }}
    empty={{ title: 'No email has been queued yet.' }}
    blocks={({ e, c }) => [
      { id: 'intro', node: <Section title="Emails" hint="Every email the site sends, in the PiggyBank theme, and what happened to each one. Addresses are masked here." /> },
      { id: 'tiles', node: <Tiles items={[{ k: 'Waiting or retrying', v: e.rows.filter((r) => r.status === 'queued').length }, { k: 'Failed', v: e.rows.filter((r) => r.status === 'failed').length, warn: e.rows.some((r) => r.status === 'failed') }, { k: 'Suppressed addresses', v: e.suppressed }]} /> },
      ...e.rows.map((r) => ({ id: r.id, find: `${r.code} ${r.to_masked} ${r.status}`, node: <Section title={r.code} hint={`To ${r.to_masked}, queued ${when(r.created_at)}${r.provider ? `, by ${r.provider}` : ''}`}><Status s={r.status} />{r.last_error ? <Row title={r.last_error} /> : null}</Section> })),
      ...c.map((x) => ({ id: `c-${x.code}`, find: `${x.code} ${x.to} ${x.when}`, node: <Row title={x.code} detail={`Goes to ${x.to}. ${x.category}. Sent when: ${x.when}`} /> }))]} />;
}
