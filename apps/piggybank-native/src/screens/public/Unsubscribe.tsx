import { useEffect, useState } from 'react';
import { H1, P, Screen, Skeleton } from '@almash/kit/native-app/ui';
import { pub } from './store';

// Site route: /unsubscribe?e=<email>&t=<token>. The link in an email opens this screen; the server checks the token.
export function Unsubscribe({ path = '/unsubscribe' }: { path?: string }) {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(path.split('?')[1] ?? '');
    const e = q.get('e') ?? '', t = q.get('t') ?? '';
    if (!e || !t) { setOk(false); return; }
    pub.unsubscribe(e, t).then((r) => setOk(r.ok && r.data.ok));
  }, [path]);
  if (ok === null) return <Screen><Skeleton lines={3} /></Screen>;
  return <Screen><H1>{ok ? 'You are unsubscribed' : 'This link is not valid'}</H1><P quiet>{ok ? 'We will not send you news by email. Messages about a request you made still reach you.' : 'Open the unsubscribe link from the newest email we sent you.'}</P></Screen>;
}
