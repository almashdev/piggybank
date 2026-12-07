import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { door } from '../../session';
import { Stack } from '../../nav';
import { Screen, Skeleton } from '@almash/kit/native-app/ui';
import { staffApi } from './api';
import { alertCue } from './sound';
import { useLive } from './kit';
import { StaffAcademy } from './StaffAcademy';
import { StaffAgreement } from './StaffAgreement';

type Ag = { required: boolean; signed: boolean; signed_before?: boolean };

/**
 * The site's team layout: until a new version of the agreement is accepted only that page opens, and while the academy gate
 * is on and the path is not passed only the academy and the guide open. It also watches for new alerts and gives the cue.
 */
export function Gated({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'loading' | 'ok' | 'agreement' | 'academy'>('loading');
  const unseen = useRef<number | null>(null);
  const check = useCallback(async () => {
    const [a, g] = await Promise.all([door.read<Ag>('staff', 'agreement'), staffApi.gate()]);
    if (a.ok && a.data.required && !a.data.signed && a.data.signed_before) return setState('agreement');
    if (g.ok && g.data.blocked) return setState('academy');
    setState('ok');
  }, []);
  useEffect(() => { void Promise.resolve().then(check); }, [check]);
  const alerts = useCallback(async () => {
    const r = await door.read<Array<{ seen: boolean; title: string }>>('staff', 'alerts');
    if (!r.ok) return;
    const fresh = r.data.filter((a) => !a.seen);
    if (unseen.current !== null && fresh.length > unseen.current && fresh[0]) void alertCue(fresh[0].title);
    unseen.current = fresh.length;
  }, []);
  useEffect(() => { void alerts(); }, [alerts]);
  useLive(['alerts'], alerts);
  if (state === 'loading') return <Screen><Skeleton lines={5} /></Screen>;
  if (state === 'agreement') return <Stack root={<StaffAgreement onSigned={check} />} />;
  if (state === 'academy') return <Stack root={<StaffAcademy />} />;
  return <>{children}</>;
}
