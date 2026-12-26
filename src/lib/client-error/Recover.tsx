'use client';
import { useEffect } from 'react';
import { describeThrown } from '@almash/kit/src/client-error/index.ts';
import { recoverInBrowser, reloadIfStale } from './recover';

// Mounted once in the root layout: a server action or chunk of an older deploy met in an event handler or a promise
// reloads the page once instead of failing (recover.ts).
// A crash that no reload fixes is sent to /api/track as a client_error: the server keeps real crashes of the site's own code only
// (migration 0042), with the message cleaned and at most 10 an hour per address.
const report = (thrown: unknown, filename = '') => {
  try {
    const message = describeThrown(thrown), stack = thrown instanceof Error ? (thrown.stack ?? '').slice(0, 4000) : '';
    navigator.sendBeacon?.('/api/track', new Blob([JSON.stringify({ kind: 'client_error', path: location.pathname, message, stack, filename: filename.slice(0, 200) })], { type: 'application/json' }));
  } catch { /* a report never breaks the page */ }
};

export function StaleBuildListener() {
  useEffect(() => {
    const onError = (ev: ErrorEvent) => { if (!reloadIfStale(ev.error ?? ev.message)) report(ev.error ?? ev.message, ev.filename); };
    const onRejection = (ev: PromiseRejectionEvent) => { if (!reloadIfStale(ev.reason)) report(ev.reason); };
    addEventListener('error', onError);
    addEventListener('unhandledrejection', onRejection);
    return () => { removeEventListener('error', onError); removeEventListener('unhandledrejection', onRejection); };
  }, []);
  return null;
}

/** The body of an error page: reloads once by itself when a reload fixes it, else offers the button. */
export function ErrorRecover({ error, reset, className }: { error: Error & { digest?: string }; reset: () => void; className?: string }) {
  useEffect(() => { recoverInBrowser(error); }, [error]);
  return (
    <div className={className} role="alert" data-testid="error-panel">
      <h1>This page did not load</h1>
      <p>It may have been open across an update, or the server was busy. Reload the page to try again.</p>
      <p><button type="button" onClick={() => { reset(); window.location.reload(); }}>Reload the page</button></p>
    </div>
  );
}
