// The service worker for push notices. A push carries no text: the worker asks /api/push/pull what to show, with its
// own subscription endpoint as the key. It caches nothing and touches no page request.
const SW = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => e.waitUntil((async () => {
  let items = [];
  try {
    const sub = await self.registration.pushManager.getSubscription();
    const r = await fetch('/api/push/pull', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub ? sub.endpoint : '' }) });
    if (r.ok) items = (await r.json()).notices || [];
  } catch (err) { items = []; }
  if (!items.length) items = [{ title: 'PiggyBank', body: 'You have a new notice.', url: '/account' }];
  for (const n of items) await self.registration.showNotification(n.title, { body: n.body || '', icon: '/icon-192.png', silent: n.quiet === true, data: { url: n.url } });
})()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/account';
  e.waitUntil(self.clients.openWindow(url.charAt(0) === '/' ? url : '/account'));
});
`;
export function GET() {
  return new Response(SW, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=3600', 'service-worker-allowed': '/' } });
}
