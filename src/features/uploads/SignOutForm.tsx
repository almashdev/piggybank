'use client';
import { staffUploads, uploads } from './queue';

/** Every Sign out: files that still wait in this browser go before the person does. A browser that never answers keeps nobody signed in. */
export function SignOutForm({ as, action, style, small = false }: { as: 'account' | 'staff'; action: () => Promise<void>; style?: React.CSSProperties; small?: boolean }) {
  const out = async () => {
    await Promise.race([(as === 'staff' ? staffUploads : uploads).signOut(), new Promise((r) => setTimeout(r, 2000))]).catch(() => undefined);
    await action();
  };
  return <form action={out} style={style}><button className={`btn${small ? ' btn--sm' : ''}`} type="submit">Sign out</button></form>;
}
