import { useContext, useEffect, useState, type ReactNode } from 'react';
import type { Answer } from '@almash/kit/native-app/api-core';
import { Aside } from '../../nav';
import { Empty, Skeleton, Screen } from '../../ui/ui';
import { getInvestorToken, investorApi, setInvestorToken } from '../../admin-api';
import { InvestorSignIn } from './InvestorSignIn';

// The investor's own session, kept apart from the team's and the cardholder's: a token in the Keychain or Keystore. Every tab of
// the Investor portal shows the sign-in until there is one, and goes back to it when the server says the session ended.
const listeners = new Set<() => void>();
let current: string | null | undefined;
export async function investorSignedIn(token: string | null) { current = token; await setInvestorToken(token); listeners.forEach((l) => l()); }
export function useInvestorToken(): string | null | undefined {
  const [t, setT] = useState<string | null | undefined>(current);
  useEffect(() => {
    let live = true;
    const sync = () => { if (live) setT(current); };
    if (current === undefined) getInvestorToken().then((v) => { current = v; sync(); });
    listeners.add(sync);
    return () => { live = false; listeners.delete(sync); };
  }, []);
  return t;
}
/** A call as the investor. A refused session sends the person back to sign-in. */
export async function inv<T>(path: string, body: Record<string, unknown> = {}): Promise<Answer<T>> {
  const r = await investorApi.post<T>(path, body);
  if (!r.ok && r.code === 'auth') await investorSignedIn(null);
  return r;
}
export function Gate({ children }: { children: ReactNode }) {
  const t = useInvestorToken(), aside = useContext(Aside);
  if (t === undefined) return <Screen><Skeleton lines={4} /></Screen>;
  if (!t && aside) return <Screen><Empty title="Your documents and updates" body="They open here after you sign in." /></Screen>;
  return t ? <>{children}</> : <InvestorSignIn />;
}
