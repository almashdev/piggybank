// The buttons on a phone alert (pure). The alert's topic is in its tag (app._push, 0050); the app registers one set of buttons
// for each name below (apps/piggybank-native/src/alerts.ts). A phone that does not know the name shows the plain alert, so a
// title is always there. iPhone reads aps.category from the message itself. On Android, Firebase draws the alert while the
// app is closed and has no buttons, so there the app must draw it from a data-only message: that road is off (ANDROID_BUTTONS)
// until a signed build has proved it on a phone, because a message that fails to draw would be no alert at all.
export type Category = 'payment' | 'topup' | 'reply';
export function categoryOf(payload: { tag?: unknown; url?: unknown } | null | undefined): Category | null {
  if (!String(payload?.url ?? '').startsWith('/account')) return null;
  const t = String(payload?.tag ?? '');
  return t === 'transactions' ? 'payment' : t === 'funding' ? 'topup' : t === 'support' || t === 'cases' ? 'reply' : null;
}
type Message = { message?: { notification?: { title?: string; body?: string }; data?: Record<string, string>; android?: Record<string, unknown>; apns?: { payload?: { aps?: Record<string, unknown> } } } };
/** An alert that can wait (pb.notice_kind.can_wait) arrives without a sound and lights no screen, at any hour: nobody tells us their time zone. */
export function hushed(m: Message, quiet: boolean): Message {
  if (!quiet || !m.message) return m;
  const x = m.message, note = { ...(x.android?.notification ?? {}) } as Record<string, unknown>, aps = { ...x.apns?.payload?.aps };
  delete note.default_sound; delete aps.sound;
  return { message: { ...x, android: { ...x.android, priority: 'NORMAL', notification: { ...note, channel_id: 'quiet' } }, ...(x.apns ? { apns: { ...x.apns, payload: { ...x.apns.payload, aps: { ...aps, 'interruption-level': 'passive' } } } } : {}) } };
}
/** The Firebase message with its buttons. */
export function withButtons(m: Message, category: Category | null, platform: string | null | undefined, androidButtons: boolean): Message {
  if (!category || !m.message) return m;
  const x = m.message, data = { ...x.data, category };
  if (platform === 'android' && androidButtons) {
    const { notification, ...rest } = x;
    return { message: { ...rest, data: { ...data, title: notification?.title ?? 'PiggyBank', body: notification?.body ?? 'Open PiggyBank to read it.' }, android: { priority: 'HIGH', ttl: x.android?.ttl ?? '86400s' } } };
  }
  return { message: { ...x, data, ...(x.apns ? { apns: { ...x.apns, payload: { ...x.apns.payload, aps: { ...x.apns.payload?.aps, category } } } } : {}) } };
}
