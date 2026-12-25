// The buttons on a phone alert (pure). The server names the set in the message (src/server/mobile-push.ts in the site); a phone
// that does not know the set shows the alert without buttons, never without words.
export type AlertAction = { id: string; title: string; opens: boolean; danger?: boolean };
export const CATEGORIES: Array<{ id: 'payment' | 'topup' | 'reply'; actions: AlertAction[] }> = [
  { id: 'payment', actions: [{ id: 'not_me', title: 'Not me: freeze my cards', opens: true, danger: true }, { id: 'ok', title: 'OK', opens: false }] },
  { id: 'topup', actions: [{ id: 'open', title: 'Open top-up', opens: true }] },
  { id: 'reply', actions: [{ id: 'open', title: 'Read and reply', opens: true }] }
];
const PRESSED: Record<string, string | null> = { not_me: '/shortcut/freeze', ok: null };
/** A tap as the kit reads it (watchAlertTaps): the alert's page, or what the button stands for: "Not me" freezes, OK opens nothing. */
export const answered = <R>(r: R, action?: string): R | { notification: { request: { content: { data: { url: string | null } } } } } =>
  (action !== undefined && action in PRESSED ? { notification: { request: { content: { data: { url: PRESSED[action]! } } } } } : r);
