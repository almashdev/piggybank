'use client';
import { useEffect, useState } from 'react';

const keyBytes = (b64u: string) => Uint8Array.from(atob(b64u.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const b64u = (b: ArrayBuffer | null) => (b ? btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '');

/** Turn push notices on or off for this browser. The browser asks for permission only after the button is pressed. */
export function PushToggle({ publicKey, as }: { publicKey: string; as: 'cardholder' | 'staff' }) {
  const [state, setState] = useState<'unknown' | 'unsupported' | 'off' | 'on' | 'blocked'>('unknown');
  const [note, setNote] = useState('');
  useEffect(() => {
    void (async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { setState('unsupported'); return; }
      if (Notification.permission === 'denied') { setState('blocked'); return; }
      const reg = await navigator.serviceWorker.getRegistration('/');
      setState((await reg?.pushManager.getSubscription()) ? 'on' : 'off');
    })().catch(() => setState('unsupported'));
  }, []);
  const post = (body: Record<string, unknown>) => fetch('/api/push/subscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, as }) });
  const turnOn = async () => {
    setNote('');
    try {
      if ((await Notification.requestPermission()) !== 'granted') { setState('blocked'); return; }
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      const r = await post({ endpoint: sub.endpoint, p256dh: b64u(sub.getKey('p256dh')), auth: b64u(sub.getKey('auth')) });
      if (!r.ok) { await sub.unsubscribe(); setNote(((await r.json()) as { error?: string }).error ?? 'Could not turn notices on.'); return; }
      setState('on');
    } catch { setNote('Could not turn notices on in this browser.'); }
  };
  const turnOff = async () => {
    try {
      const sub = await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription();
      if (sub) { await post({ endpoint: sub.endpoint, off: true }); await sub.unsubscribe(); }
      setState('off');
    } catch { setNote('Could not turn notices off. Try again.'); }
  };
  if (state === 'unknown') return null;
  if (state === 'unsupported') return <p className="muted">This browser does not support push notices.</p>;
  if (state === 'blocked') return <p className="muted">Notices are blocked for this site in your browser settings.</p>;
  return (<div className="push-toggle">
    {state === 'on' ? <><p className="ok-note">Push notices are on in this browser.</p><button type="button" className="btn btn--sm" onClick={turnOff}>Turn notices off</button></>
      : <button type="button" className="btn btn--sm" onClick={turnOn}>Turn on push notices</button>}
    {note && <p className="alert" role="alert">{note}</p>}
  </div>);
}
