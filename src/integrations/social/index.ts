// Social channels (CARD_SPEC 7.2): one adapter per channel with the same three calls (publish, metrics, health), a
// fake for tests and local work, and the live clients of each platform's official API. The database decides what may be
// published (an approval record for that exact text); these only carry it. Tokens live in the server's secrets.
import { createHash } from 'node:crypto';

export type ChannelId = 'x' | 'telegram_channel' | 'instagram' | 'facebook' | 'threads' | 'tiktok';
/** `mediaUrl` is a short-lived signed link to the file in the private bucket (see media.ts); the platforms pull from it. */
export interface MediaRef { url: string; type: 'image' | 'video' }
/** `more` are the other pictures or videos of a carousel, in order; `thread` the posts that follow the first one (X and Threads). */
export interface OutPost { id: string; channel: ChannelId; text: string; altText: string | null; format: string; mediaUrl: string | null; mediaType?: 'image' | 'video' | null; link: string | null; idempotency: string; more?: MediaRef[]; thread?: string[] }
/** What the inbox pull needs: our recent posts on the channel (comments are read per post) and the newest item already seen. */
export interface InboxScope { posts: string[]; since?: string | null }
/** A comment or a direct message from the audience, as the platform gave it. */
export interface InboxItem { externalId: string; kind: 'comment' | 'dm'; author: string; body: string; postId: string | null }
export interface Metrics { impressions: number; engagements: number; clicks: number; follows: number; video_completion?: number | null }
export interface Health { ok: boolean; handle?: string; quotaLeft?: number; expiresAt?: string; note?: string }
export interface SocialAdapter {
  readonly channel: ChannelId;
  /** `problem`: the first post is out but a later one of its thread is not. It is never sent again from the start. */
  publish(p: OutPost): Promise<{ postId: string; url: string | null; problem?: string }>;
  metrics(postId: string): Promise<Metrics>;
  health(): Promise<Health>;
  /** Comments and DMs since the last pull (the engagement inbox, CARD_SPEC 7.4). Channels without it have no inbox yet. */
  inbox?(scope?: InboxScope): Promise<InboxItem[]>;
  /** One reply to one inbox item: a public reply to a comment, a message in the DM thread. */
  reply?(item: { externalId: string; kind: 'comment' | 'dm'; author: string; postId: string | null }, text: string): Promise<{ id: string }>;
}
export class SocialRefused extends Error {}
type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

const json = async (r: Response, who: string) => {
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new SocialRefused(`${who} answered ${r.status}${r.status === 401 ? ' (token expired or revoked)' : ''}: ${JSON.stringify(j).slice(0, 160)}`);
  return j;
};
const T = () => AbortSignal.timeout(15_000);
type Row = Record<string, unknown>;
const list = (x: unknown): Row[] => (Array.isArray(x) ? (x as Row[]) : []);
const files = (p: OutPost): MediaRef[] => [...(p.mediaUrl ? [{ url: p.mediaUrl, type: p.mediaType ?? (p.format === 'video' ? 'video' as const : 'image' as const) }] : []), ...(p.more ?? [])];
/** Ask until a platform has read the file: every 5 seconds for up to a minute and a half. */
async function until(done: () => Promise<boolean>, who: string): Promise<void> {
  for (let n = 0; n < 18; n++) { if (await done()) return; await new Promise((r) => setTimeout(r, 5000)); }
  throw new SocialRefused(`${who} is still reading the file. It is tried again.`);
}
/** The posts after the first. The first one is out: a later failure is a note for a person, never a new start. */
async function follow(first: string, texts: string[] | undefined, one: (text: string, replyTo: string) => Promise<string>): Promise<string | undefined> {
  let last = first, n = 1;
  try { for (const t of texts ?? []) { last = await one(t, last); n += 1; } } catch (e) { return `Post ${n + 1} of ${(texts?.length ?? 0) + 1} in the thread was not sent. Add the rest by hand. ${(e as Error).message}`.slice(0, 300); }
  return undefined;
}

/** The fake: remembers what it published (one post per idempotency key) and reports steady numbers. */
export function fakeSocial(channel: ChannelId): SocialAdapter & { posted: Map<string, OutPost>; replies: Map<string, string> } {
  const posted = new Map<string, OutPost>(), replies = new Map<string, string>();
  const hasInbox = channel === 'x' || channel === 'instagram' || channel === 'facebook' || channel === 'tiktok';
  return {
    channel, posted, replies,
    // four fixed items a channel: two basic questions, one about an account and one plain comment, so the rules can be seen working
    ...(hasInbox ? {
      async inbox(): Promise<InboxItem[]> {
        return [
          { externalId: `fake_${channel}_1`, kind: 'comment', author: 'pigfan_one', body: 'How much does the card cost?', postId: null },
          { externalId: `fake_${channel}_2`, kind: 'dm', author: 'pigfan_two', body: 'Why is my balance wrong? My account shows $0.', postId: null },
          { externalId: `fake_${channel}_3`, kind: 'comment', author: 'pigfan_three', body: 'Love the pig!', postId: null },
          { externalId: `fake_${channel}_4`, kind: 'dm', author: 'pigfan_four', body: 'How do I get a card?', postId: null }
        ];
      },
      async reply(item: { externalId: string }, text: string) { replies.set(item.externalId, text); return { id: `reply_${item.externalId}` }; }
    } : {}),
    async publish(p) {
      const id = `${channel}_${createHash('sha256').update(p.idempotency).digest('hex').slice(0, 16)}`;
      posted.set(id, p);
      return { postId: id, url: `https://social.example.test/${channel}/${id}` };
    },
    async metrics(postId) { const n = parseInt(createHash('sha256').update(postId).digest('hex').slice(0, 4), 16); return { impressions: 500 + (n % 2000), engagements: 20 + (n % 150), clicks: n % 40, follows: n % 7, video_completion: null }; },
    async health() { return { ok: true, handle: `piggybank-${channel}`, quotaLeft: 100 }; }
  };
}

/** X API v2 (pay per use): posts with the OAuth 2.0 user token of the brand account (docs.x.com, read Dec 2026). Up to 4 pictures or one
 *  video a post. Mentions: GET /2/users/{id}/mentions with since_id. A reply is a post with reply.in_reply_to_tweet_id, and X allows it on
 *  the self-serve plans only when the author mentioned or quoted us, which is what the inbox holds. The posts of our own thread use the
 *  same field: not confirmed by the page for the self-serve plans, so a refusal there comes back as a note. */
export function xAdapter(env: Env, f: Fetch = fetch): SocialAdapter | null {
  const token = env.X_USER_TOKEN, base = 'https://api.x.com/2';
  if (!token) return null;
  const h = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const auth = { authorization: `Bearer ${token}` };
  // The media is pulled from the short-lived signed link, then uploaded to X (images in one call; videos in the
  // initialize, append and finalize steps, waiting for X to finish processing).
  const upload = async (url: string, type: 'image' | 'video', alt: string | null): Promise<string> => {
    const file = await f(url, { signal: AbortSignal.timeout(60_000) });
    if (!file.ok) throw new SocialRefused(`The media link answered ${file.status}`);
    const bytes = new Uint8Array(await file.arrayBuffer()), mime = type === 'video' ? 'video/mp4' : (bytes[0] === 0x89 ? 'image/png' : 'image/jpeg');
    const part = (b: Uint8Array) => new Blob([Buffer.from(b)], { type: mime });
    let id: string;
    if (type === 'image') {
      const fd = new FormData(); fd.set('media', part(bytes)); fd.set('media_category', 'tweet_image');
      id = String(((await json(await f(`${base}/media/upload`, { method: 'POST', headers: auth, body: fd, signal: T() }), 'X')).data as { id?: string } | undefined)?.id ?? '');
    } else {
      id = String(((await json(await f(`${base}/media/upload/initialize`, { method: 'POST', headers: h, body: JSON.stringify({ media_type: mime, total_bytes: bytes.length, media_category: 'tweet_video' }), signal: T() }), 'X')).data as { id?: string } | undefined)?.id ?? '');
      if (!id) throw new SocialRefused('X gave no media id');
      const CH = 4 * 1024 * 1024;
      for (let i = 0; i * CH < bytes.length; i++) {
        const fd = new FormData(); fd.set('media', part(bytes.subarray(i * CH, (i + 1) * CH))); fd.set('segment_index', String(i));
        await json(await f(`${base}/media/upload/${id}/append`, { method: 'POST', headers: auth, body: fd, signal: AbortSignal.timeout(60_000) }), 'X');
      }
      let info = ((await json(await f(`${base}/media/upload/${id}/finalize`, { method: 'POST', headers: auth, signal: T() }), 'X')).data as { processing_info?: { state?: string; check_after_secs?: number } } | undefined)?.processing_info;
      for (let n = 0; info && info.state !== 'succeeded' && n < 12; n++) {
        if (info.state === 'failed') throw new SocialRefused('X could not process the video');
        await new Promise((r) => setTimeout(r, Math.min(Math.max(info!.check_after_secs ?? 2, 1), 10) * 1000));
        info = ((await json(await f(`${base}/media/upload?command=STATUS&media_id=${id}`, { headers: auth, signal: T() }), 'X')).data as { processing_info?: { state?: string; check_after_secs?: number } } | undefined)?.processing_info;
      }
    }
    if (!id) throw new SocialRefused('X gave no media id');
    if (alt) await f(`${base}/media/metadata`, { method: 'POST', headers: h, body: JSON.stringify({ id, metadata: { alt_text: { text: alt.slice(0, 1000) } } }), signal: T() }).catch(() => undefined);
    return id;
  };
  let me: string | null = null;
  const tweet = async (body: Row): Promise<string> => {
    const j = await json(await f(`${base}/tweets`, { method: 'POST', headers: h, body: JSON.stringify(body), signal: T() }), 'X');
    const id = String((j.data as { id?: string } | undefined)?.id ?? '');
    if (!id) throw new SocialRefused('X gave no post id');
    return id;
  };
  return {
    channel: 'x',
    async publish(p) {
      const all = files(p), ids: string[] = [];
      if (all.length > 4) throw new SocialRefused('X takes up to 4 pictures in a post.');
      for (const m of all) ids.push(await upload(m.url, m.type, p.altText));
      const id = await tweet({ text: p.text, ...(ids.length ? { media: { media_ids: ids } } : {}) });
      const problem = await follow(id, p.thread, (text, to) => tweet({ text, reply: { in_reply_to_tweet_id: to } }));
      return { postId: id, url: `https://x.com/i/web/status/${id}`, ...(problem ? { problem } : {}) };
    },
    async inbox(scope) {
      me ??= String(((await json(await f(`${base}/users/me`, { headers: auth, signal: T() }), 'X')).data as Row | undefined)?.id ?? '');
      const q = new URLSearchParams({ max_results: '50', expansions: 'author_id', 'tweet.fields': 'author_id,conversation_id', 'user.fields': 'username', ...(scope?.since ? { since_id: scope.since } : {}) });
      const j = await json(await f(`${base}/users/${me}/mentions?${q}`, { headers: auth, signal: T() }), 'X');
      const names = new Map(list((j.includes as Row | undefined)?.users).map((u) => [String(u.id), String(u.username)]));
      return list(j.data).filter((d) => String(d.author_id) !== me).map((d) => ({ externalId: String(d.id), kind: 'comment' as const, author: names.get(String(d.author_id)) ?? 'unknown', body: String(d.text ?? ''), postId: d.conversation_id && d.conversation_id !== d.id ? String(d.conversation_id) : null }));
    },
    async reply(item, text) { return { id: await tweet({ text, reply: { in_reply_to_tweet_id: item.externalId } }) }; },
    async metrics(id) {
      const j = await json(await f(`${base}/tweets/${encodeURIComponent(id)}?tweet.fields=public_metrics,non_public_metrics`, { headers: h, signal: T() }), 'X');
      const d = (j.data ?? {}) as { public_metrics?: Record<string, number>; non_public_metrics?: Record<string, number> };
      const pm = d.public_metrics ?? {}, np = d.non_public_metrics ?? {};
      return { impressions: pm.impression_count ?? np.impression_count ?? 0, engagements: (pm.like_count ?? 0) + (pm.retweet_count ?? 0) + (pm.reply_count ?? 0) + (pm.quote_count ?? 0), clicks: np.url_link_clicks ?? 0, follows: 0 };
    },
    async health() { const j = await json(await f(`${base}/users/me`, { headers: h, signal: T() }), 'X'); return { ok: true, handle: String((j.data as { username?: string } | undefined)?.username ?? '') }; }
  };
}

/** The Telegram channel: our bot is an admin of it. Text goes with sendMessage, one picture or video with sendPhoto or sendVideo by its
 *  link, 2 to 10 files as one album with sendMediaGroup (core.telegram.org/bots/api, read Dec 2026). NOT verified, from memory: a caption
 *  holds 1,024 characters, and Telegram reads a link of up to 5 MB for a picture and 20 MB for a video. A longer text follows as its own
 *  message. The Bot API gives no view counts and a channel has no comments, so there is no inbox. */
export function telegramChannel(env: Env, f: Fetch = fetch): SocialAdapter | null {
  const token = env.TELEGRAM_BOT_TOKEN, chat = env.TELEGRAM_CHANNEL_ID;
  if (!token || !chat) return null;
  const api = async (method: string, body: Record<string, unknown>) => {
    const j = await json(await f(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: T() }), 'Telegram');
    if (j.ok !== true) throw new SocialRefused(`Telegram refused: ${String(j.description ?? '')}`.slice(0, 200));
    return j.result as Record<string, unknown> | Array<Record<string, unknown>>;
  };
  return {
    channel: 'telegram_channel',
    async publish(p) {
      const all = files(p), inCaption = p.text.length <= 1024, cap = inCaption ? { caption: p.text } : {};
      if (all.length > 10) throw new SocialRefused('Telegram takes up to 10 files in a post.');
      const text = () => api('sendMessage', { chat_id: chat, text: p.text, link_preview_options: { is_disabled: !p.link } });
      const out = !all.length ? await text() : all.length === 1 ? await api(all[0]!.type === 'video' ? 'sendVideo' : 'sendPhoto', { chat_id: chat, [all[0]!.type === 'video' ? 'video' : 'photo']: all[0]!.url, ...cap })
        : await api('sendMediaGroup', { chat_id: chat, media: all.map((m, i) => ({ type: m.type === 'video' ? 'video' : 'photo', media: m.url, ...(i === 0 ? cap : {}) })) });
      const problem = all.length && !inCaption ? await text().then(() => undefined, (e: Error) => `The picture is out, its text is not. Add the text by hand. ${e.message}`.slice(0, 300)) : undefined;
      const r = (Array.isArray(out) ? out[0] : out) ?? {}, id = String(r.message_id ?? ''), user = String((r.chat as { username?: string } | undefined)?.username ?? '');
      return { postId: id, url: user ? `https://t.me/${user}/${id}` : null, ...(problem ? { problem } : {}) };
    },
    async metrics() { return { impressions: 0, engagements: 0, clicks: 0, follows: 0 }; },
    async health() { const r = (await api('getChat', { chat_id: chat })) as Row; return { ok: true, handle: String(r.username ?? r.title ?? '') }; }
  };
}

/** Meta (developers.facebook.com, read Dec 2026). Instagram: a container per file, then one of type CAROUSEL (2 to 10, JPEG only), then
 *  media_publish. The Facebook Page: one photo or video, or several photos added unpublished and attached to one feed post. Threads: TEXT,
 *  IMAGE, VIDEO or CAROUSEL (2 to 20), the posts of a thread as replies with reply_to_id. Files are read by the platform first: the
 *  container's status is asked until it is finished. Comments are read per post and answered with the documented reply calls; direct
 *  messages need a separate permission and are not read. Nothing here was tried against the live service: no accounts exist yet. */
export function metaAdapter(channel: 'instagram' | 'facebook' | 'threads', env: Env, f: Fetch = fetch): SocialAdapter | null {
  const v = env.META_GRAPH_VERSION ?? 'v21.0';
  const conf = { instagram: { token: env.META_IG_TOKEN, id: env.META_IG_USER_ID, base: `https://graph.facebook.com/${v}` }, facebook: { token: env.META_PAGE_TOKEN, id: env.META_PAGE_ID, base: `https://graph.facebook.com/${v}` },
    threads: { token: env.THREADS_TOKEN, id: env.THREADS_USER_ID, base: 'https://graph.threads.net/v1.0' } }[channel];
  if (!conf.token || !conf.id) return null;
  const call = async (path: string, params: Record<string, string>, method = 'POST') => {
    const q = new URLSearchParams({ ...params, access_token: conf.token! });
    return json(await f(method === 'GET' ? `${conf.base}${path}?${q}` : `${conf.base}${path}`, method === 'GET' ? { signal: T() } : { method, body: q, signal: T() }), channel);
  };
  // Instagram calls the field status_code, Threads status. An answer without it is taken as ready: the publish call says if it is not.
  const ready = (id: string, field: 'status' | 'status_code') => until(async () => {
    const j = await call(`/${id}`, { fields: field === 'status' ? 'status,error_message' : field }, 'GET'), s = String(j[field] ?? 'FINISHED');
    if (s === 'ERROR' || s === 'EXPIRED') throw new SocialRefused(`${channel} could not read the file${j.error_message ? `: ${String(j.error_message)}` : ''}`.slice(0, 200));
    return s === 'FINISHED' || s === 'PUBLISHED';
  }, channel);
  const comments = (id: string) => channel === 'instagram' ? call(`/${id}/comments`, { fields: 'id,text,username,from', limit: '50' }, 'GET')
    : channel === 'facebook' ? call(`/${id}/comments`, { fields: 'id,message,from', filter: 'stream', order: 'reverse_chronological', limit: '50' }, 'GET')
      : call(`/${id}/conversation`, { fields: 'id,text,username,is_reply_owned_by_me', limit: '50' }, 'GET');
  return {
    channel,
    async inbox(scope) {
      const out: InboxItem[] = [], mine = new Set([conf.id!]); let failed: unknown = null, read = 0;
      const own = channel === 'instagram' ? String((await call(`/${conf.id}`, { fields: 'username' }, 'GET')).username ?? '') : '';
      for (const post of scope?.posts ?? []) {
        try {
          const j = await comments(post); read += 1;
          for (const c of list(j.data)) {
            const from = (c.from ?? {}) as Row, author = String(c.username ?? from.username ?? from.name ?? 'unknown');
            if (c.is_reply_owned_by_me === true || mine.has(String(from.id ?? '')) || (own && author === own)) continue;
            out.push({ externalId: String(c.id), kind: 'comment', author, body: String(c.text ?? c.message ?? ''), postId: post });
          }
        } catch (e) { failed = e; } // one deleted post does not hide the comments of the others
      }
      if (failed && !read) throw failed;
      return out;
    },
    async reply(item, text) {
      if (item.kind !== 'comment') throw new SocialRefused(`Direct messages on ${channel} are answered in its own app.`);
      if (channel === 'instagram') return { id: String((await call(`/${item.externalId}/replies`, { message: text })).id) };
      if (channel === 'facebook') return { id: String((await call(`/${item.externalId}/comments`, { message: text })).id) };
      const c = await call(`/${conf.id}/threads`, { media_type: 'TEXT', text, reply_to_id: item.externalId });
      return { id: String((await call(`/${conf.id}/threads_publish`, { creation_id: String(c.id) })).id) };
    },
    async publish(p) {
      const all = files(p), video = p.mediaType === 'video' || (!p.mediaType && p.format === 'video');
      if (channel === 'facebook') {
        if (all.length > 1) {
          if (all.some((m) => m.type === 'video')) throw new SocialRefused('Facebook takes one video or several pictures, not a mix.');
          const ids: string[] = [];
          for (const m of all) ids.push(String((await call(`/${conf.id}/photos`, { url: m.url, published: 'false' })).id));
          const j = await call(`/${conf.id}/feed`, { message: p.text, ...Object.fromEntries(ids.map((id, i) => [`attached_media[${i}]`, JSON.stringify({ media_fbid: id })])) });
          return { postId: String(j.id), url: `https://www.facebook.com/${String(j.id)}` };
        }
        const j = p.mediaUrl
          ? await call(`/${conf.id}/${video ? 'videos' : 'photos'}`, video ? { file_url: p.mediaUrl, description: p.text } : { url: p.mediaUrl, caption: p.text })
          : await call(`/${conf.id}/feed`, { message: p.text, ...(p.link ? { link: p.link } : {}) });
        const id = String(j.post_id ?? j.id);
        return { postId: id, url: `https://www.facebook.com/${id}` };
      }
      if (channel === 'instagram' && !p.mediaUrl) throw new SocialRefused('Instagram needs an image or a video: add the media to the post first.');
      if (channel === 'threads') {
        const post = async (text: string, media: MediaRef[], replyTo?: string): Promise<string> => {
          const at: Record<string, string> = replyTo ? { reply_to_id: replyTo } : {}, alt: Record<string, string> = p.altText ? { alt_text: p.altText.slice(0, 1000) } : {};
          const one = (m: MediaRef): Record<string, string> => ({ media_type: m.type === 'video' ? 'VIDEO' : 'IMAGE', [m.type === 'video' ? 'video_url' : 'image_url']: m.url, ...alt });
          let made: Row;
          if (!media.length) made = await call(`/${conf.id}/threads`, { media_type: 'TEXT', text, ...at });
          else if (media.length === 1) made = await call(`/${conf.id}/threads`, { ...one(media[0]!), text, ...at });
          else {
            const kids: string[] = [];
            for (const m of media) kids.push(String((await call(`/${conf.id}/threads`, { ...one(m), is_carousel_item: 'true' })).id));
            for (const k of kids) await ready(k, 'status');
            made = await call(`/${conf.id}/threads`, { media_type: 'CAROUSEL', children: kids.join(','), text, ...at });
          }
          if (media.length) await ready(String(made.id), 'status');
          return String((await call(`/${conf.id}/threads_publish`, { creation_id: String(made.id) })).id);
        };
        const id = await post(p.text, all), problem = await follow(id, p.thread, (t, to) => post(t, [], to));
        return { postId: id, url: null, ...(problem ? { problem } : {}) };
      }
      if (all.length > 10) throw new SocialRefused('Instagram takes up to 10 files in a post.');
      const kids: string[] = [];
      if (all.length > 1) for (const m of all) kids.push(String((await call(`/${conf.id}/media`, { ...(m.type === 'video' ? { media_type: 'VIDEO', video_url: m.url } : { image_url: m.url }), is_carousel_item: 'true' })).id));
      for (const k of kids) await ready(k, 'status_code');
      const created = kids.length
        ? await call(`/${conf.id}/media`, { media_type: 'CAROUSEL', children: kids.join(','), caption: p.text })
        : await call(`/${conf.id}/media`, video ? { media_type: 'REELS', video_url: p.mediaUrl!, caption: p.text } : { image_url: p.mediaUrl!, caption: p.text, ...(p.altText ? { alt_text: p.altText } : {}) });
      if (video || kids.length) await ready(String(created.id), 'status_code');
      const j = await call(`/${conf.id}/media_publish`, { creation_id: String(created.id) });
      return { postId: String(j.id), url: null };
    },
    async metrics(id) {
      const metric = channel === 'instagram' ? 'reach,total_interactions,follows' : channel === 'threads' ? 'views,likes,replies,reposts' : 'post_impressions,post_clicks,post_reactions_by_type_total';
      const j = await call(`/${id}/insights`, { metric }, 'GET');
      const m = Object.fromEntries(((j.data ?? []) as Array<{ name: string; values?: Array<{ value: number | Record<string, number> }> }>).map((d) => { const x = d.values?.[0]?.value; return [d.name, typeof x === 'number' ? x : x ? Object.values(x).reduce((a, b) => a + b, 0) : 0]; }));
      return { impressions: m.reach ?? m.views ?? m.post_impressions ?? 0, engagements: m.total_interactions ?? (m.likes ?? 0) + (m.replies ?? 0) + (m.reposts ?? 0) + (m.post_reactions_by_type_total ?? 0), clicks: m.post_clicks ?? 0, follows: m.follows ?? 0 };
    },
    async health() {
      const j = await call(`/${conf.id}`, { fields: channel === 'facebook' ? 'name' : 'username' }, 'GET');
      const out: Health = { ok: true, handle: String(j.username ?? j.name ?? '') };
      if (channel === 'instagram') { const q = await call(`/${conf.id}/content_publishing_limit`, { fields: 'quota_usage,config' }, 'GET').catch(() => null); const d = (q?.data as Array<{ quota_usage?: number; config?: { quota_total?: number } }> | undefined)?.[0]; if (d) out.quotaLeft = (d.config?.quota_total ?? 25) - (d.quota_usage ?? 0); }
      if (env[`${channel.toUpperCase()}_TOKEN_EXPIRES`]) out.expiresAt = env[`${channel.toUpperCase()}_TOKEN_EXPIRES`];
      return out;
    }
  };
}

/** A Threads token lives 60 days; one that is a day old or more can be exchanged for a new 60 days (developers.facebook.com, long-lived
 *  tokens, read Dec 2026: this call is documented on graph.threads.com). */
export async function refreshThreadsToken(token: string, f: Fetch = fetch): Promise<{ token: string; expiresAt: string }> {
  const j = await json(await f(`https://graph.threads.com/refresh_access_token?${new URLSearchParams({ grant_type: 'th_refresh_token', access_token: token })}`, { signal: T() }), 'Threads');
  const t = j.access_token, s = Number(j.expires_in);
  if (typeof t !== 'string' || t.length < 10 || !Number.isFinite(s) || s <= 0) throw new SocialRefused('Threads gave no new token');
  return { token: t, expiresAt: new Date(Date.now() + s * 1000).toISOString() };
}

/** TikTok Content Posting API (Direct Post, video from a URL). Comments: no call of the official API was found, so there is no inbox. Until the app passes TikTok's audit, posts are private
 *  (SELF_ONLY) and the database turns each one into a manual task instead (the channel's audited switch). */
export function tiktokAdapter(env: Env, f: Fetch = fetch): SocialAdapter | null {
  const token = env.TIKTOK_TOKEN;
  if (!token) return null;
  const h = { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=UTF-8' };
  return {
    channel: 'tiktok',
    async publish(p) {
      if (!p.mediaUrl) throw new SocialRefused('TikTok needs the video: add the media to the post first.');
      const j = await json(await f('https://open.tiktokapis.com/v2/post/publish/video/init/', { method: 'POST', headers: h, signal: T(),
        body: JSON.stringify({ post_info: { title: p.text.slice(0, 2200), privacy_level: env.TIKTOK_AUDITED === '1' ? 'PUBLIC_TO_EVERYONE' : 'SELF_ONLY', disable_comment: true, disable_duet: true, disable_stitch: true, brand_content_toggle: true },
          source_info: { source: 'PULL_FROM_URL', video_url: p.mediaUrl } }) }), 'TikTok');
      const id = String((j.data as { publish_id?: string } | undefined)?.publish_id ?? '');
      if (!id) throw new SocialRefused('TikTok gave no publish id');
      return { postId: id, url: null };
    },
    async metrics() { return { impressions: 0, engagements: 0, clicks: 0, follows: 0 }; },
    async health() { const j = await json(await f('https://open.tiktokapis.com/v2/user/info/?fields=display_name', { headers: h, signal: T() }), 'TikTok'); return { ok: true, handle: String(((j.data as { user?: { display_name?: string } })?.user)?.display_name ?? '') }; }
  };
}

const fakes = new Map<ChannelId, ReturnType<typeof fakeSocial>>();
/** The adapter for a channel: the fake in test mode, the live client when its keys are set, otherwise none. */
export function socialFor(channel: ChannelId, fake: boolean, env: Env = process.env, f: Fetch = fetch): SocialAdapter | null {
  if (fake) { if (!fakes.has(channel)) fakes.set(channel, fakeSocial(channel)); return fakes.get(channel)!; }
  switch (channel) {
    case 'x': return xAdapter(env, f);
    case 'telegram_channel': return telegramChannel(env, f);
    case 'instagram': case 'facebook': case 'threads': return metaAdapter(channel, env, f);
    case 'tiktok': return tiktokAdapter(env, f);
  }
}
export const CHANNELS: readonly ChannelId[] = ['x', 'telegram_channel', 'instagram', 'facebook', 'threads', 'tiktok'];
