'use server';
import { revalidatePath } from 'next/cache';
import { dbMessage } from '@/lib/db/repo';
import { write } from '@/lib/server/session';
import type { ActState } from './portal';

const rethrow = (e: unknown) => { if ((e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e; };

/** One action on many rows. The database runs each row on its own and says why a row was refused. */
export async function bulkAct(_: ActState, fd: FormData): Promise<ActState> {
  let d: { act: string; with: Record<string, string> }, items: Array<Record<string, unknown>>;
  try {
    d = JSON.parse(String(fd.get('_do') ?? '')) as typeof d;
    items = fd.getAll('row').map((x) => { const s = String(x); return s.startsWith('{') ? (JSON.parse(s) as Record<string, unknown>) : { id: s }; });
  } catch { return { error: 'Choose what to do with the rows.' }; }
  if (!items.length) return { error: 'Tick at least one row first.' };
  try {
    const r = await write<{ done: number; refused: Array<{ id: string; why: string }> }>('staff', 'bulk', { act: d.act, with: d.with, items });
    const path = String(fd.get('_path') ?? '');
    if (path.startsWith('/')) revalidatePath(path);
    const why = [...new Set(r.refused.map((x) => x.why))].slice(0, 3).join(' ');
    if (!r.done) return { error: `None were done. ${why}` };
    return { ok: r.refused.length ? `${r.done} done, ${r.refused.length} not: ${why}` : `${r.done} done.` };
  } catch (e) { rethrow(e); return { error: dbMessage(e) }; }
}

/** One Save for the settings page: only the fields that differ from what was shown are sent. */
export async function saveSettings(_: ActState, fd: FormData): Promise<ActState> {
  const changes: Record<string, unknown> = {};
  for (const [k, raw] of fd.entries()) {
    const m = /^s:(text|longtext|url|number|switch|list):([a-z][a-z0-9_]{1,62})$/.exec(k);
    if (!m || typeof raw !== 'string') continue;
    const was = String(fd.get(`was:${m[2]}`) ?? ''), v = m[1] === 'longtext' ? raw.replace(/\r\n/g, '\n') : raw;
    if (v === was) continue;
    if (m[1] === 'number') { if (v.trim() === '' || Number.isNaN(Number(v))) return { error: `Enter a number for ${m[2]!.replace(/_/g, ' ')}.` }; changes[m[2]!] = Number(v); }
    else if (m[1] === 'switch') changes[m[2]!] = v === 'true';
    else if (m[1] === 'list') { try { changes[m[2]!] = JSON.parse(v); } catch { return { error: `The list for ${m[2]!.replace(/_/g, ' ')} is not complete.` }; } }
    else changes[m[2]!] = v;
  }
  const n = Object.keys(changes).length;
  if (!n) return { error: 'Nothing was changed yet.' };
  try {
    const r = await write<{ saved: number; held: number; later: string | null }>('admin', 'settings_save', { changes });
    revalidatePath('/admin/settings');
    return { ok: [r.saved ? `${r.saved} ${r.saved === 1 ? 'setting' : 'settings'} saved.` : '', r.held ? `${r.held} ${r.held === 1 ? 'waits' : 'wait'} for a second Admin.` : '', r.later ?? ''].filter(Boolean).join(' ') };
  } catch (e) { rethrow(e); return { error: dbMessage(e) }; }
}
