import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { call } from '@/lib/db/repo';
import { sha256hex } from '@/lib/crypto/enc';
import { getHolder } from '@/server/account';
import { confirmRunAction } from '@/server/actions/card';

// The secure step behind a bot button that needs the PIN: what it will do, then the PIN, here and never in the chat.
export const metadata = { title: 'Confirm with your PIN', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const t = (await searchParams).t ?? '';
  const h = await getHolder();
  if (!h) redirect(`/account/sign-in?next=${encodeURIComponent(`/account/confirm?t=${t}`)}`);
  const c = /^[0-9a-f]{36}$/.test(t) ? await call<{ op: string; summary: string; expires_at: string } | null>('ch_confirm_get', { p_sid: h.sid, p_token_hash: sha256hex(t) }).catch(() => null) : null;
  return (<>
    <p className="kicker">Secure step</p><h1>Confirm with your PIN</h1>
    {!c ? <p className="alert">This link has run out or belongs to another account. Start again in the bot.</p> : <div className="card stage">
      <p className="lead">{c.summary}</p>
      <ActionForm action={confirmRunAction} submit="Confirm"><input type="hidden" name="t" value={t} />
        <div className="field"><label className="label" htmlFor="pin">Your 6-digit PIN</label><input className="input" id="pin" name="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" required /></div></ActionForm>
      <p className="hint">This link works once, for 10 minutes. PiggyBank will never ask for your PIN in Telegram.</p></div>}
  </>);
}
