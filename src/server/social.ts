import 'server-only';
import { call } from '@/lib/db/repo';
import { env } from '@/lib/server/env';
import { CHANNELS, socialFor, type ChannelId } from '@/integrations/social';
import { signedMediaUrl } from '@/server/social-media';

// The social jobs: publish what the database hands out (approved for that exact text, its time reached, not paused),
// pull results back nightly, keep each channel's health, and make next month's calendar on the 20th. Nothing here
// decides what may be published.
const fake = () => env.fake();

export async function publishDue(): Promise<number> {
  const d = await call<{ paused: string | null; items: Array<{ id: string; channel: ChannelId; text: string; alt_text: string | null; format: string; media_key: string | null; media_type: 'image' | 'video' | null; link_secs: number; link: string | null; idempotency: string }> }>('social_due', { p_limit: 10 });
  for (const it of d.items) {
    const a = socialFor(it.channel, fake());
    if (!a) { await call('social_done', { p_id: it.id, p_ok: false, p_error: `${it.channel} is not connected` }); continue; }
    try {
      // the file goes out through a short-lived signed link: the platforms pull it, nothing in the bucket is public
      const mediaUrl = it.media_key ? signedMediaUrl(it.media_key, it.link_secs) : null;
      const r = await a.publish({ id: it.id, channel: it.channel, text: it.text, altText: it.alt_text, format: it.format, mediaUrl, mediaType: it.media_type, link: it.link, idempotency: it.idempotency });
      await call('social_done', { p_id: it.id, p_ok: true, p_post_id: r.postId, p_url: r.url });
    } catch (e) { await call('social_done', { p_id: it.id, p_ok: false, p_error: (e as Error).message.slice(0, 300) }); }
  }
  return d.items.length;
}
export async function pullMetrics(): Promise<number> {
  const due = await call<Array<{ id: string; channel: ChannelId; post_id: string }>>('social_metrics_due');
  let n = 0;
  for (const v of due) {
    const a = socialFor(v.channel, fake());
    if (!a) continue;
    try { await call('social_metrics_put', { p_id: v.id, p: { ...(await a.metrics(v.post_id)), day: new Date().toISOString().slice(0, 10) } }); n += 1; } catch { /* the next night tries again */ }
  }
  return n;
}
export async function channelHealth(): Promise<number> {
  for (const c of CHANNELS) {
    const a = socialFor(c, fake());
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
  for (const c of CHANNELS) {
    const a = socialFor(c, fake());
    if (!a?.inbox) continue;
    try {
      const items = await a.inbox();
      if (items.length) n += (await call<{ new: number }>('social_inbox_put', { p: { channel: c, items: items.map((i) => ({ external_id: i.externalId, kind: i.kind, author: i.author, body: i.body, post_id: i.postId })) } })).new;
    } catch { /* the next pull tries again */ }
  }
  const due = await call<Array<{ id: string; channel: ChannelId; external_id: string; kind: 'comment' | 'dm'; author: string; post_ref: string | null; text: string }>>('social_inbox_due', { p_limit: 20 });
  for (const r of due) {
    const a = socialFor(r.channel, fake());
    try {
      if (!a?.reply) throw new Error(`${r.channel} cannot send replies yet`);
      await a.reply({ externalId: r.external_id, kind: r.kind, author: r.author, postId: r.post_ref }, r.text);
      await call('social_inbox_done', { p_id: r.id, p_ok: true });
    } catch (e) { await call('social_inbox_done', { p_id: r.id, p_ok: false, p_error: (e as Error).message.slice(0, 300) }); }
  }
  return n;
}
