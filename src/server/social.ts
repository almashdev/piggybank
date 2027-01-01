import 'server-only';
import { isoDay } from '@almash/kit/time';
import { call } from '@/lib/db/repo';
import { env } from '@/lib/server/env';
import { open, seal } from '@/lib/crypto/enc';
import { CHANNELS, refreshThreadsToken, socialFor, type ChannelId, type MediaRef } from '@/integrations/social';
import { signedMediaUrl } from '@/server/social-media';

// The social jobs: publish what the database hands out (approved for that exact text, its time reached, not paused),
// pull results back nightly, keep each channel's health, and make next month's calendar on the 20th. Nothing here
// decides what may be published.
const fake = () => env.fake();
const AAD = 'social:threads';
type Tok = { token_enc: string; expires_at: string; refreshed_at: string } | null;
/** The channel's client. The Threads token renews itself, so its newest copy is in the database, sealed; the server's secret starts it. */
async function client(c: ChannelId) {
  if (c !== 'threads' || fake()) return socialFor(c, fake());
  const t = await call<Tok>('social_token_get', { p_channel: c }).catch(() => null);
  if (!t || Date.parse(t.expires_at) < Date.now()) return socialFor(c, false);
  try { return socialFor(c, false, { ...process.env, THREADS_TOKEN: open(env.keyEnc(), Buffer.from(t.token_enc, 'base64'), AAD).toString('utf8'), THREADS_TOKEN_EXPIRES: t.expires_at }); } catch { return socialFor(c, false); }
}
/** Renew the Threads token once a week, long before its 60 days end. If the stored one is refused, the server's own is tried. */
export async function refreshTokens(): Promise<number> {
  if (fake() || !process.env.THREADS_USER_ID) return 0;
  const t = await call<Tok>('social_token_get', { p_channel: 'threads' });
  if (t && Date.now() - Date.parse(t.refreshed_at) < 7 * 86_400_000) return 0;
  const stored = t ? (() => { try { return open(env.keyEnc(), Buffer.from(t.token_enc, 'base64'), AAD).toString('utf8'); } catch { return null; } })() : null;
  let last: unknown = null;
  for (const token of [stored, process.env.THREADS_TOKEN]) {
    if (!token) continue;
    try {
      const n = await refreshThreadsToken(token);
      await call('social_token_put', { p_channel: 'threads', p_enc: seal(env.keyEnc(), n.token, AAD).toString('base64'), p_expires: n.expiresAt });
      return 1;
    } catch (e) { last = e; }
  }
  if (last) throw last;
  return 0;
}

export async function publishDue(): Promise<number> {
  const d = await call<{ paused: string | null; items: Array<{ id: string; channel: ChannelId; text: string; alt_text: string | null; format: string; media_key: string | null; media_type: 'image' | 'video' | null; thread?: string[]; more?: Array<{ key: string; type: 'image' | 'video' }>; link_secs: number; link: string | null; idempotency: string }> }>('social_due', { p_limit: 10 });
  for (const it of d.items) {
    const a = await client(it.channel);
    if (!a) { await call('social_done', { p_id: it.id, p_ok: false, p_error: `${it.channel} is not connected` }); continue; }
    try {
      // the file goes out through a short-lived signed link: the platforms pull it, nothing in the bucket is public
      const mediaUrl = it.media_key ? signedMediaUrl(it.media_key, it.link_secs) : null;
      const r = await a.publish({ id: it.id, channel: it.channel, text: it.text, altText: it.alt_text, format: it.format, mediaUrl, mediaType: it.media_type, thread: it.thread ?? [], more: (it.more ?? []).map((m): MediaRef => ({ url: signedMediaUrl(m.key, it.link_secs), type: m.type })), link: it.link, idempotency: it.idempotency });
      await call('social_done', { p_id: it.id, p_ok: true, p_post_id: r.postId, p_url: r.url, p_error: r.problem ?? null });
    } catch (e) { await call('social_done', { p_id: it.id, p_ok: false, p_error: (e as Error).message.slice(0, 300) }); }
  }
  return d.items.length;
}
export async function pullMetrics(): Promise<number> {
  const due = await call<Array<{ id: string; channel: ChannelId; post_id: string }>>('social_metrics_due');
  let n = 0;
  for (const v of due) {
    const a = await client(v.channel);
    if (!a) continue;
    try { await call('social_metrics_put', { p_id: v.id, p: { ...(await a.metrics(v.post_id)), day: isoDay() } }); n += 1; } catch { /* the next night tries again */ }
  }
  return n;
}
export async function channelHealth(): Promise<number> {
  for (const c of CHANNELS) {
    const a = await client(c);
    if (!a) { await call('social_channel_state', { p: { id: c, status: 'off' } }); continue; }
    try {
      const h = await a.health();
      await call('social_channel_state', { p: { id: c, status: 'connected', handle: h.handle ?? null, quota_left: h.quotaLeft ?? null, expires_at: h.expiresAt ?? null } });
    } catch (e) { await call('social_channel_state', { p: { id: c, status: /401|expired|revoked/i.test((e as Error).message) ? 'expired' : 'error' } }); }
  }
  return CHANNELS.length;
}
export const socialTick = () => call('social_tick');

/** The engagement inbox (CARD_SPEC 7.4): new comments and DMs from every channel that has an inbox, then the replies that wait
 *  (the database decided each one: a labelled AI answer to a basic question, or a person's reply). A failed send is tried
 *  again; an automatic answer that cannot be sent goes to staff. */
export async function pullInbox(): Promise<number> {
  let n = 0;
  const recent = await call<Partial<Record<ChannelId, string[]>>>('social_recent_posts');
  for (const c of CHANNELS) {
    const a = await client(c);
    if (!a?.inbox) continue;
    try {
      const seen = `social_since:${c}`, since = c === 'x' ? await call<string | null>('sync_get', { p_key: seen }) : null;
      const items = await a.inbox({ posts: recent[c] ?? [], since });
      if (items.length) n += (await call<{ new: number }>('social_inbox_put', { p: { channel: c, items: items.map((i) => ({ external_id: i.externalId, kind: i.kind, author: i.author, body: i.body, post_id: i.postId })) } })).new;
      // X counts every mention it hands out: the next pull starts after the newest one
      if (c === 'x' && !fake() && items.length) await call('sync_set', { p_key: seen, p_value: items.map((i) => BigInt(i.externalId)).reduce((x, y) => (x > y ? x : y)).toString() });
    } catch { /* the next pull tries again */ }
  }
  const due = await call<Array<{ id: string; channel: ChannelId; external_id: string; kind: 'comment' | 'dm'; author: string; post_ref: string | null; text: string }>>('social_inbox_due', { p_limit: 20 });
  for (const r of due) {
    const a = await client(r.channel);
    try {
      if (!a?.reply) throw new Error(`${r.channel} cannot send replies yet`);
      await a.reply({ externalId: r.external_id, kind: r.kind, author: r.author, postId: r.post_ref }, r.text);
      await call('social_inbox_done', { p_id: r.id, p_ok: true });
    } catch (e) { await call('social_inbox_done', { p_id: r.id, p_ok: false, p_error: (e as Error).message.slice(0, 300) }); }
  }
  return n;
}
