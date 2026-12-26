import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { door } from '../../session';
import { TabStack } from '../../nav';
import { Screen, Skeleton } from '../../ui/ui';
import { staffApi } from './api';
import { setBadges } from '../../badges';
import { ButtonsCtx, type Buttons } from '../../bar';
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
    if (a.ok && a.data?.required && !a.data.signed && a.data.signed_before) return setState('agreement');
    if (g.ok && g.data?.blocked) return setState('academy');
    setState('ok');
  }, []);
  useEffect(() => { void Promise.resolve().then(check); }, [check]);
  // the gate opens as soon as the last lesson is passed
  useEffect(() => { if (state !== 'academy') return; const t = setInterval(() => { void check(); }, 20_000); return () => clearInterval(t); }, [state, check]);
  const alerts = useCallback(async () => {
    const r = await door.read<Array<{ seen: boolean }>>('staff', 'alerts');
    if (!r.ok || !Array.isArray(r.data)) return;
    const fresh = r.data.filter((a) => !a.seen);
    if (unseen.current !== null && fresh.length > unseen.current ) void alertCue();
    unseen.current = fresh.length;
    setBadges({ 'team.today': fresh.length });
  }, []);
  useEffect(() => { void alerts(); }, [alerts]);
  useLive(['alerts'], alerts);
  const Agree = useCallback(() => <StaffAgreement onSigned={check} />, [check]);
  // while the gate is closed the bar leads nowhere past it: the guide and a bug report stay
  const all = useContext(ButtonsCtx);
  const gate = useCallback<Buttons>((at, push) => ({ ...all(at, push), todo: null, alerts: null, search: null }), [all]);
  if (state === 'loading') return <Screen><Skeleton lines={5} /></Screen>;
  if (state === 'agreement') return <ButtonsCtx.Provider value={gate}><TabStack place="gate" root={Agree} title="Staff agreement" /></ButtonsCtx.Provider>;
  if (state === 'academy') return <ButtonsCtx.Provider value={gate}><TabStack place="gate" root={StaffAcademy} title="Academy" /></ButtonsCtx.Provider>;
  return <>{children}</>;
}
