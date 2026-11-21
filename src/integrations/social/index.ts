// Social channels (CARD_SPEC 7.2): one adapter per channel with the same three calls (publish, metrics, health), a
// fake for tests and local work, and the live clients of each platform's official API. The database decides what may be
// published (an approval record for that exact text); these only carry it. Tokens live in the server's secrets.
import { createHash } from 'node:crypto';

export type ChannelId = 'x' | 'telegram_channel' | 'instagram' | 'facebook' | 'threads' | 'tiktok';
/** `mediaUrl` is a short-lived signed link to the file in the private bucket (see media.ts); the platforms pull from it. */
export interface OutPost { id: string; channel: ChannelId; text: string; altText: string | null; format: string; mediaUrl: string | null; mediaType?: 'image' | 'video' | null; link: string | null; idempotency: string }
/** A comment or a direct message from the audience, as the platform gave it. */
export interface InboxItem { externalId: string; kind: 'comment' | 'dm'; author: string; body: string; postId: string | null }
export interface Metrics { impressions: number; engagements: number; clicks: number; follows: number; video_completion?: number | null }
export interface Health { ok: boolean; handle?: string; quotaLeft?: number; expiresAt?: string; note?: string }
export interface SocialAdapter {
  readonly channel: ChannelId;
  publish(p: OutPost): Promise<{ postId: string; url: string | null }>;
  metrics(postId: string): Promise<Metrics>;
  health(): Promise<Health>;
  /** Comments and DMs since the last pull (the engagement inbox, CARD_SPEC 7.4). Channels without it have no inbox yet. */
  inbox?(): Promise<InboxItem[]>;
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

/** X API v2 (pay per use): text posts with the OAuth 2.0 user token of the brand account. */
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
  return {
    channel: 'x',
    async publish(p) {
      const media = p.mediaUrl ? await upload(p.mediaUrl, p.mediaType === 'video' || p.format === 'video' ? 'video' : 'image', p.altText) : null;
      const j = await json(await f(`${base}/tweets`, { method: 'POST', headers: h, body: JSON.stringify({ text: p.text, ...(media ? { media: { media_ids: [media] } } : {}) }), signal: T() }), 'X');
      const id = String((j.data as { id?: string } | undefined)?.id ?? '');
      if (!id) throw new SocialRefused('X gave no post id');
      return { postId: id, url: `https://x.com/i/web/status/${id}` };
    },
    async metrics(id) {
      const j = await json(await f(`${base}/tweets/${encodeURIComponent(id)}?tweet.fields=public_metrics,non_public_metrics`, { headers: h, signal: T() }), 'X');
      const d = (j.data ?? {}) as { public_metrics?: Record<string, number>; non_public_metrics?: Record<string, number> };
      const pm = d.public_metrics ?? {}, np = d.non_public_metrics ?? {};
      return { impressions: pm.impression_count ?? np.impression_count ?? 0, engagements: (pm.like_count ?? 0) + (pm.retweet_count ?? 0) + (pm.reply_count ?? 0) + (pm.quote_count ?? 0), clicks: np.url_link_clicks ?? 0, follows: 0 };
    },
    async health() { const j = await json(await f(`${base}/users/me`, { headers: h, signal: T() }), 'X'); return { ok: true, handle: String((j.data as { username?: string } | undefined)?.username ?? '') }; }
  };
}

/** The Telegram channel: our bot is an admin of it and posts with sendMessage. The Bot API gives no view counts. */
export function telegramChannel(env: Env, f: Fetch = fetch): SocialAdapter | null {
  const token = env.TELEGRAM_BOT_TOKEN, chat = env.TELEGRAM_CHANNEL_ID;
  if (!token || !chat) return null;
  const api = async (method: string, body: Record<string, unknown>) => {
    const j = await json(await f(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: T() }), 'Telegram');
    if (j.ok !== true) throw new SocialRefused(`Telegram refused: ${String(j.description ?? '')}`.slice(0, 200));
    return j.result as Record<string, unknown>;
  };
  return {
    channel: 'telegram_channel',
    async publish(p) {
      const r = await api('sendMessage', { chat_id: chat, text: p.text, link_preview_options: { is_disabled: !p.link } });
      const id = String(r.message_id ?? ''), user = String((r.chat as { username?: string } | undefined)?.username ?? '');
      return { postId: id, url: user ? `https://t.me/${user}/${id}` : null };
    },
    async metrics() { return { impressions: 0, engagements: 0, clicks: 0, follows: 0 }; },
    async health() { const r = await api('getChat', { chat_id: chat }); return { ok: true, handle: String(r.username ?? r.title ?? '') }; }
  };
}

/** Meta Graph API: Instagram (image or video, after App Review), the Facebook Page and Threads (text). */
export function metaAdapter(channel: 'instagram' | 'facebook' | 'threads', env: Env, f: Fetch = fetch): SocialAdapter | null {
  const v = env.META_GRAPH_VERSION ?? 'v21.0';
  const conf = { instagram: { token: env.META_IG_TOKEN, id: env.META_IG_USER_ID, base: `https://graph.facebook.com/${v}` }, facebook: { token: env.META_PAGE_TOKEN, id: env.META_PAGE_ID, base: `https://graph.facebook.com/${v}` },
    threads: { token: env.THREADS_TOKEN, id: env.THREADS_USER_ID, base: 'https://graph.threads.net/v1.0' } }[channel];
  if (!conf.token || !conf.id) return null;
  const call = async (path: string, params: Record<string, string>, method = 'POST') => {
    const q = new URLSearchParams({ ...params, access_token: conf.token! });
    return json(await f(method === 'GET' ? `${conf.base}${path}?${q}` : `${conf.base}${path}`, method === 'GET' ? { signal: T() } : { method, body: q, signal: T() }), channel);
  };
  return {
    channel,
    async publish(p) {
      const video = p.mediaType === 'video' || (!p.mediaType && p.format === 'video');
      if (channel === 'facebook') {
        const j = p.mediaUrl
          ? await call(`/${conf.id}/${video ? 'videos' : 'photos'}`, video ? { file_url: p.mediaUrl, description: p.text } : { url: p.mediaUrl, caption: p.text })
          : await call(`/${conf.id}/feed`, { message: p.text, ...(p.link ? { link: p.link } : {}) });
        const id = String(j.post_id ?? j.id);
        return { postId: id, url: `https://www.facebook.com/${id}` };
      }
      if (channel === 'instagram' && !p.mediaUrl) throw new SocialRefused('Instagram needs an image or a video: add the media to the post first.');
      const created = channel === 'instagram'
        ? await call(`/${conf.id}/media`, video ? { media_type: 'REELS', video_url: p.mediaUrl!, caption: p.text } : { image_url: p.mediaUrl!, caption: p.text, ...(p.altText ? { alt_text: p.altText } : {}) })
        : await call(`/${conf.id}/threads`, p.mediaUrl ? (video ? (() => { throw new SocialRefused('Threads takes text and images here: take Threads off this video post.'); })() : { media_type: 'IMAGE', image_url: p.mediaUrl, text: p.text }) : { media_type: 'TEXT', text: p.text });
      const j = await call(channel === 'instagram' ? `/${conf.id}/media_publish` : `/${conf.id}/threads_publish`, { creation_id: String(created.id) });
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

/** TikTok Content Posting API (Direct Post, video from a URL). Until the app passes TikTok's audit, posts are private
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
