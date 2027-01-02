import Link from 'next/link';
import { read } from '@/lib/server/session';
import { asideWords, CHANNELS, inboxHref, type Channel } from './inbox';
import { when } from './ui';

interface Line { at: string; channel: Channel | 'call' | 'notice'; ref: string | null; out: boolean; by: string | null; body: string; /** an email from their address that nobody linked */ unsure: boolean; /** set aside, and why */ why: string | null }
const NAMES: Record<Line['channel'], string> = { ...CHANNELS, case: 'Case', lead: 'Contact form', call: 'Call', notice: 'Update in the account' };
/** Everything one person wrote and got, over every channel, newest first. Sign-in emails are never listed. */
export async function History({ holder, lead, before, path }: { holder?: string; lead?: string; before?: string; path: string }) {
  const at = before && !Number.isNaN(Date.parse(before)) ? before : undefined;
  const rows = await read<Line[]>('staff', 'person_history', { ...(holder ? { holder } : { lead }), ...(at ? { before: at } : {}) });
  return (<section className="panel" id="history"><h2>Messages and history</h2>
    {!rows.length && <p className="hint">{at ? 'Nothing before this.' : 'Nothing yet.'}</p>}
    <div className="desk__log" role="log" aria-label="Messages and history">{rows.map((r, i) => <p key={i} className={`bubble${r.out ? ' bubble--out' : ''}`}>{r.body}<small>{[r.by, NAMES[r.channel], r.why ? `set aside: ${asideWords(r.why)}` : r.unsure ? 'address not verified' : null, when(r.at)].filter(Boolean).join(' · ')}{r.ref && <> · <Link href={inboxHref({ show: 'all', open: `${r.channel}:${r.ref}` })}>Open</Link></>}</small></p>)}</div>
    {rows.length === 60 && <p><Link href={`${path}${path.includes('?') ? '&' : '?'}before=${encodeURIComponent(rows[59]!.at)}#history`}>Show earlier</Link></p>}</section>);
}
