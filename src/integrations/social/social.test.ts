import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeSocial, metaAdapter, socialFor, SocialRefused, telegramChannel, tiktokAdapter, xAdapter, CHANNELS } from './index.ts';

const post = { id: 'v1', channel: 'x' as const, text: 'Top up your card with USDT in a minute.', altText: null, format: 'text', mediaUrl: null, link: null, idempotency: 'v1:hash' };
test('the fake publishes once per idempotency key and reports numbers', async () => {
  const f = fakeSocial('x');
  const a = await f.publish(post), b = await f.publish(post);
  assert.equal(a.postId, b.postId);
  assert.equal(f.posted.size, 1);
  assert.ok((await f.metrics(a.postId)).impressions > 0);
});
test('no keys, no live adapter: the channel stays off and posts become manual tasks', () => {
  for (const c of CHANNELS) assert.equal(socialFor(c, false, {}), null, c);
  assert.ok(socialFor('x', true));
});
test('X posts the approved text with the user token and returns its id', async () => {
  let sent: { url: string; body: string; auth: string } | null = null;
  const f = (async (url: string, i: RequestInit) => { sent = { url, body: String(i.body), auth: (i.headers as Record<string, string>).authorization! }; return new Response(JSON.stringify({ data: { id: '1890000000000000001' } }), { status: 201 }); }) as unknown as typeof fetch;
  const r = await xAdapter({ X_USER_TOKEN: 'tok' }, f)!.publish(post);
  assert.equal(r.postId, '1890000000000000001');
  assert.equal(sent!.url, 'https://api.x.com/2/tweets');
  assert.equal(JSON.parse(sent!.body).text, post.text);
  assert.equal(sent!.auth, 'Bearer tok');
});
test('an expired token is a clear refusal (the channel is marked expired)', async () => {
  const f = (async () => new Response('{"title":"Unauthorized"}', { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(xAdapter({ X_USER_TOKEN: 'tok' }, f)!.publish(post), (e: Error) => e instanceof SocialRefused && /401.*token/.test(e.message));
});
test('the Telegram channel posts through the bot and links the message', async () => {
  const f = (async () => new Response(JSON.stringify({ ok: true, result: { message_id: 42, chat: { username: 'piggybankcards' } } }))) as unknown as typeof fetch;
  assert.deepEqual(await telegramChannel({ TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHANNEL_ID: '@piggybankcards' }, f)!.publish({ ...post, channel: 'telegram_channel' }), { postId: '42', url: 'https://t.me/piggybankcards/42' });
});
test('Instagram and TikTok refuse a post without its media; Threads publishes in two steps', async () => {
  await assert.rejects(metaAdapter('instagram', { META_IG_TOKEN: 't', META_IG_USER_ID: '1' })!.publish({ ...post, channel: 'instagram' }), /image or a video/);
  await assert.rejects(tiktokAdapter({ TIKTOK_TOKEN: 't' })!.publish({ ...post, channel: 'tiktok' }), /video/);
  const urls: string[] = [];
  const f = (async (u: string) => { urls.push(u); return new Response(JSON.stringify({ id: urls.length === 1 ? 'c1' : 'p1' })); }) as unknown as typeof fetch;
  assert.equal((await metaAdapter('threads', { THREADS_TOKEN: 't', THREADS_USER_ID: '9' }, f)!.publish({ ...post, channel: 'threads' })).postId, 'p1');
  assert.deepEqual(urls, ['https://graph.threads.net/v1.0/9/threads', 'https://graph.threads.net/v1.0/9/threads_publish']);
});
test('TikTok stays private until the audit is passed', async () => {
  let body = '';
  const f = (async (_u: string, i: RequestInit) => { body = String(i.body); return new Response(JSON.stringify({ data: { publish_id: 'pub1' } })); }) as unknown as typeof fetch;
  await tiktokAdapter({ TIKTOK_TOKEN: 't' }, f)!.publish({ ...post, channel: 'tiktok', mediaUrl: 'https://piggybank.cards/x.mp4' });
  assert.equal(JSON.parse(body).post_info.privacy_level, 'SELF_ONLY');
  assert.equal(JSON.parse(body).post_info.brand_content_toggle, true);
});
test('X uploads an image from the signed link, then posts with its media id and alt text', async () => {
  const calls: string[] = []; let tweet = '';
  const f = (async (u: string, i?: RequestInit) => {
    calls.push(`${i?.method ?? 'GET'} ${u}`);
    if (u.startsWith('https://piggybank.cards/api/social-media/')) return new Response(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]));
    if (u.endsWith('/media/upload')) return new Response(JSON.stringify({ data: { id: 'm1' } }));
    if (u.endsWith('/media/metadata')) return new Response('{}');
    tweet = String(i?.body); return new Response(JSON.stringify({ data: { id: '77' } }));
  }) as unknown as typeof fetch;
  const r = await xAdapter({ X_USER_TOKEN: 'tok' }, f)!.publish({ ...post, format: 'image', mediaType: 'image', mediaUrl: 'https://piggybank.cards/api/social-media/abc', altText: 'A pink card' });
  assert.equal(r.postId, '77');
  assert.deepEqual(JSON.parse(tweet).media, { media_ids: ['m1'] });
  assert.ok(calls[0]!.startsWith('GET https://piggybank.cards/api/social-media/') && calls.some((c) => c.endsWith('/media/metadata')));
});
test('X sends a video in initialize, append and finalize steps', async () => {
  const calls: string[] = [];
  const f = (async (u: string, i?: RequestInit) => {
    calls.push(u.replace('https://api.x.com/2', ''));
    if (u.includes('social-media')) return new Response(new Uint8Array(10));
    if (u.endsWith('/initialize')) return new Response(JSON.stringify({ data: { id: 'v9' } }));
    if (u.endsWith('/finalize')) return new Response(JSON.stringify({ data: { id: 'v9' } }));
    if (u.endsWith('/append')) return new Response('{}');
    return new Response(JSON.stringify({ data: { id: '78', body: String(i?.body) } }));
  }) as unknown as typeof fetch;
  await xAdapter({ X_USER_TOKEN: 'tok' }, f)!.publish({ ...post, format: 'video', mediaType: 'video', mediaUrl: 'https://piggybank.cards/api/social-media/abc' });
  assert.deepEqual(calls.filter((c) => !c.includes('social-media')), ['/media/upload/initialize', '/media/upload/v9/append', '/media/upload/v9/finalize', '/tweets']);
});
test('Instagram posts an image or a Reel from the link; Facebook posts a photo; Threads takes a video', async () => {
  const seen: string[] = [];
  const f = (async (u: string, i?: RequestInit) => { seen.push(`${u.split('/').slice(-1)[0]} ${String(i?.body)}`); return new Response(JSON.stringify({ id: 'x1', post_id: 'pg_1' })); }) as unknown as typeof fetch;
  const img = { ...post, channel: 'instagram' as const, format: 'image', mediaType: 'image' as const, mediaUrl: 'https://piggybank.cards/api/social-media/t' };
  await metaAdapter('instagram', { META_IG_TOKEN: 't', META_IG_USER_ID: '1' }, f)!.publish(img);
  await metaAdapter('instagram', { META_IG_TOKEN: 't', META_IG_USER_ID: '1' }, f)!.publish({ ...img, format: 'video', mediaType: 'video' });
  assert.ok(seen[0]!.includes('image_url=') && seen[2]!.includes('media_type=REELS') && seen[2]!.includes('video_url='));
  const fb = await metaAdapter('facebook', { META_PAGE_TOKEN: 't', META_PAGE_ID: '2' }, f)!.publish({ ...img, channel: 'facebook' });
  assert.equal(fb.postId, 'pg_1'); assert.ok(seen.some((s) => s.startsWith('photos ')));
  await metaAdapter('threads', { THREADS_TOKEN: 't', THREADS_USER_ID: '9' }, f)!.publish({ ...img, channel: 'threads', format: 'video', mediaType: 'video' });
  assert.ok(seen.some((s) => s.startsWith('threads ') && s.includes('media_type=VIDEO') && s.includes('video_url=')));
});
test('the fake inbox gives two basic questions, an account question and a comment, and keeps replies', async () => {
  const f = fakeSocial('instagram'), items = await f.inbox!();
  assert.equal(items.length, 4);
  await f.reply!(items[0]!, 'Hello');
  assert.equal(f.replies.get(items[0]!.externalId), 'Hello');
  assert.equal(fakeSocial('threads').inbox, undefined);
});
