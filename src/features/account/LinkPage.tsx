import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { ActionForm, type FormState } from '@/components/client';

/** The page behind a link we sent. It says whose link it is and changes nothing until the button is pressed. */
export const linkMeta = (title: string): Metadata => ({ title, robots: { index: false, follow: false }, referrer: 'no-referrer' });
export function LinkPage({ kicker = 'Your account', title, children, action, submit, token, ask, to }: { /** the account page it opens */ to?: string; kicker?: string; title: string; children: ReactNode; action: (s: FormState, fd: FormData) => Promise<FormState>; submit: string; token: string; ask?: string }) {
  return (<>
    <p className="kicker">{kicker}</p><h1>{title}</h1>
    {children}
    <div className="card"><ActionForm action={action} submit={submit}>
      <input type="hidden" name="t" value={token} />
      {to && <input type="hidden" name="to" value={to} />}
      {ask && <label className="row"><input type="checkbox" name="mine" required /> <span>{ask}</span></label>}
    </ActionForm></div>
    <p><Link href="/account/sign-in">Other ways to sign in</Link></p>
  </>);
}
