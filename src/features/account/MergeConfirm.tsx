'use client';
import { useState } from 'react';
import { stop } from '@almash/kit/time';
import { ActionForm } from '@/components/client';
import { at } from '@/features/card/format';
import type { MyMerge } from '@/features/card/merge';
import type { ProofNeed } from '@/server/account-security';
import { mergeConfirmAction, mergeRefuseAction } from '@/server/actions/account';
import { ProofField } from './ProofField';

/** The person says that the second account is theirs: from both accounts, the second time with the code that the first one showed. */
export function MergeConfirm({ m, n }: { m: MyMerge; n: ProofNeed }) {
  const [shown, setShown] = useState(false), mine = m.mine || shown; // once the code is on the page this side is confirmed, also before a reload
  const no = <div style={{ marginTop: 12 }}><ActionForm action={mergeRefuseAction} submit="No, it is not mine" className="inline" small quiet><input type="hidden" name="id" value={m.id} /></ActionForm></div>;
  if (m.mine && m.theirs) return <div className="card" role="status"><h2>Both accounts are confirmed</h2><p>Our team joins this account with {m.other} now. You get an email when it is done. Until then you can still stop it.</p>{no}</div>;
  return (<div className="card" role="status"><h2>Is {m.other} your account too?</h2>
    <p>Our team was asked to join it with this one. {m.stays ? 'This account stays, and the other one goes into it.' : 'This account goes into the other one, and then it no longer exists by itself.'} Cards, balance, points and history come together.</p>
    <p><strong>After that, whoever signs in to {m.other} can use the balance, cards and points of this account too.</strong></p>
    <p className="hint" style={{ marginBottom: 16 }}>{m.theirs ? `You confirmed ${m.other}. Type the code it showed you.` : mine ? `You confirmed this account. Now sign in to ${m.other}, open Security there and type the code. Lost it? Make a new one here.` : 'Confirm it here first. You get a code to type in the other account.'} You have until {stop(at(m.until))}</p>
    <ActionForm action={mergeConfirmAction} onOk={(r) => { if (r.secret) setShown(true); }} submit={m.theirs ? 'Confirm with the code' : mine ? 'Show me a new code' : 'Yes, both are mine'}><input type="hidden" name="id" value={m.id} />
      {m.theirs && <div className="field"><label className="label" htmlFor="mg-code">The 6-digit code from the other account</label><input className="input" id="mg-code" name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} autoComplete="one-time-code" required /></div>}
      <ProofField n={n} id="mg-proof" first /></ActionForm>
    {no}</div>);
}
