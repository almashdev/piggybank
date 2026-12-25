// A browser can drop a push subscription by itself (the push service expired it, the worker was cleared). This puts it
// back with no tap and no permission question, only for the person who turned notices on in this browser and has not
// turned them off. ported from the reference platform's subscribesAgain rule.

export type PushAs = 'cardholder' | 'staff';
/** Whose notices this browser should get: the side of the site and the person's id. */
export interface PushWho { as: PushAs; who: string }
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const key = (as: PushAs) => `pb-push-on:${as}`;
export const markOn = (store: () => Store, p: PushWho) => { try { store().setItem(key(p.as), p.who); } catch { /* storage is off */ } };
/** Turn off takes the whole browser subscription with it, so it clears both sides. */
export const clearOn = (store: () => Store) => { try { store().removeItem(key('cardholder')); store().removeItem(key('staff')); } catch { /* storage is off */ } };
export const wasOn = (store: () => Store, p: PushWho) => { try { return store().getItem(key(p.as)) === p.who; } catch { return false; } };

/** Subscribe again only where notices were on, permission is still given (so the browser asks nothing) and nothing is there now. */
export const subscribesAgain = (s: { permission: string; subscribed: boolean; hasKey: boolean; wasOn: boolean }) =>
  s.permission === 'granted' && !s.subscribed && s.hasKey && s.wasOn;

export const keyBytes = (b64u: string) => Uint8Array.from(atob(b64u.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const b64u = (b: ArrayBuffer | null) => (b ? btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '');

export const post = (as: PushAs, body: Record<string, unknown>) => fetch('/api/push/subscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, as }) });

/** Subscribes this browser and tells the server. A refused subscription is dropped again; the server's words come back. */
export async function subscribe(publicKey: string, p: PushWho): Promise<{ ok: boolean; error?: string }> {
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  const r = await post(p.as, { endpoint: sub.endpoint, p256dh: b64u(sub.getKey('p256dh')), auth: b64u(sub.getKey('auth')) });
  if (r.ok) { markOn(() => localStorage, p); return { ok: true }; }
  await sub.unsubscribe();
  return { ok: false, error: ((await r.json().catch(() => ({}))) as { error?: string }).error };
}

let running: Promise<void> | null = null;
/** Puts back a dropped subscription. One run at a time, so the page's button reads the result and never races it. */
export function keepNotices(publicKey: string, p: PushWho): Promise<void> {
  running ??= (async () => {
    if (!publicKey || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
    const reg = await navigator.serviceWorker.getRegistration('/');
    const subscribed = !!(await reg?.pushManager.getSubscription());
    if (subscribesAgain({ permission: Notification.permission, subscribed, hasKey: true, wasOn: wasOn(() => localStorage, p) })) await subscribe(publicKey, p);
  })().catch(() => { /* tried again on the next page or return */ }).finally(() => { running = null; });
  return running;
}
