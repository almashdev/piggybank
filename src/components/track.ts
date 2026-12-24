/** One first-party event to our own server. No third party, no fingerprint; it never breaks the page. */
export const send = (kind: string, path: string, detail?: Record<string, string>) => {
  try {
    const body = JSON.stringify({ kind, path, referrer: document.referrer.slice(0, 300), detail, utm: Object.fromEntries([...new URLSearchParams(location.search)].filter(([k]) => k.startsWith('utm_')).slice(0, 5)) });
    if (!navigator.sendBeacon?.('/api/track', new Blob([body], { type: 'application/json' }))) void fetch('/api/track', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json' } });
  } catch { /* the beacon never breaks the page */ }
};
