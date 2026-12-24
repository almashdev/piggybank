// The buttons on a phone alert (pure). The server names the set in the message (src/server/mobile-push.ts in the site); a phone
// that does not know the set shows the alert without buttons, never without words.
export type AlertAction = { id: string; title: string; opens: boolean; danger?: boolean };
export const CATEGORIES: Array<{ id: 'payment' | 'topup' | 'reply'; actions: AlertAction[] }> = [
  { id: 'payment', actions: [{ id: 'not_me', title: 'Not me: freeze my cards', opens: true, danger: true }, { id: 'ok', title: 'OK', opens: false }] },
  { id: 'topup', actions: [{ id: 'open', title: 'Open top-up', opens: true }] },
  { id: 'reply', actions: [{ id: 'open', title: 'Read and reply', opens: true }] }
];
/** What a tap on an alert opens: a site address, or "/shortcut/freeze" for Not me. Null when there is nothing to open. */
export function tapUrl(data: unknown, action?: string): string | null {
  if (action === 'ok') return null;
  if (action === 'not_me') return '/shortcut/freeze';
  const u = data && typeof data === 'object' ? (data as { url?: unknown }).url : null;
  return typeof u === 'string' && /^\/(?!\/)/.test(u) ? u : null;
}
