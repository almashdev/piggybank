'use client';
import { useEffect, useState } from 'react';
import { clearOn, keepNotices, post, subscribe, type PushWho } from './push-again';

/** On every signed-in page: a subscription the browser dropped is put back, on load and on return. Shows nothing. */
export function PushKeep({ publicKey, as, who }: { publicKey: string } & PushWho) {
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') void keepNotices(publicKey, { as, who }); };
    again();
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [publicKey, as, who]);
  return null;
}

/** Turn push notices on or off for this browser. The browser asks for permission only after the button is pressed. */
export function PushToggle({ publicKey, as, who }: { publicKey: string } & PushWho) {
  const [state, setState] = useState<'unknown' | 'unsupported' | 'off' | 'on' | 'blocked'>('unknown');
  const [note, setNote] = useState('');
  useEffect(() => {
    void (async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { setState('unsupported'); return; }
      if (Notification.permission === 'denied') { setState('blocked'); return; }
      await keepNotices(publicKey, { as, who });
      const reg = await navigator.serviceWorker.getRegistration('/');
      setState((await reg?.pushManager.getSubscription()) ? 'on' : 'off');
    })().catch(() => setState('unsupported'));
  }, [publicKey, as, who]);
  const turnOn = async () => {
    setNote('');
    try {
      if ((await Notification.requestPermission()) !== 'granted') { setState('blocked'); return; }
      const r = await subscribe(publicKey, { as, who });
      if (!r.ok) { setNote(r.error ?? 'Could not turn notices on.'); return; }
      setState('on');
    } catch { setNote('Could not turn notices on in this browser.'); }
  };
  const turnOff = async () => {
    clearOn(() => localStorage);
    try {
      const sub = await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription();
      if (sub) { await post(as, { endpoint: sub.endpoint, off: true }); await sub.unsubscribe(); }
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
