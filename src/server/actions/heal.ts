'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { dbMessage } from '@/lib/db/repo';
import { requireAdmin, write } from '@/lib/server/session';

// Admin > Self-healing and the Admin's email rules (migration 0042, kit heal and admin-email-quiet): every change goes through
// the door as the signed-in Admin, and the database checks the Admin again.
const back = (ok: boolean, m: string): never => redirect(`/admin/self-healing?ok=${ok ? 1 : 0}&m=${encodeURIComponent(m)}`);
const s = (f: FormData, k: string) => { const v = f.get(k); return typeof v === 'string' ? v.trim() : ''; };
async function run(name: 'heal_resolve' | 'heal_save_fix' | 'heal_toggle', p: Record<string, unknown>, done: string): Promise<void> {
  await requireAdmin('/admin/self-healing');
  try { await write('admin', name, p); } catch (e) { back(false, dbMessage(e)); }
  back(true, done);
}
export async function healResolve(f: FormData): Promise<void> { await run('heal_resolve', { incident: s(f, 'incident'), note: s(f, 'note') }, 'Resolved.'); }
export async function healSaveFix(f: FormData): Promise<void> { await run('heal_save_fix', { incident: s(f, 'incident'), action: s(f, 'action') }, 'Saved to the fix library and resolved.'); }
export async function healToggle(f: FormData): Promise<void> { await run('heal_toggle', { id: s(f, 'id'), enabled: s(f, 'enabled') === 'true' }, s(f, 'enabled') === 'true' ? 'Switched on.' : 'Switched off.'); }
export async function emailRuleSet(f: FormData): Promise<void> {
  await requireAdmin('/admin/settings');
  try { await write('admin', 'email_rule_set', { template: s(f, 'template'), mode: s(f, 'mode') || null }); } catch { /* the page shows the unchanged rule */ }
  revalidatePath('/admin/settings');
}
