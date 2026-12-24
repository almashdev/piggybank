import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metaAdapter, refreshThreadsToken, telegramChannel, xAdapter, type OutPost } from './index.ts';

// Recorded answers in the shape each platform documents (read Dec 2026); no live account exists to try them on.
const post: OutPost = { id: 'v', channel: 'x', text: 'First post.', altText: null, format: 'text', mediaUrl: null, link: null, idempotency: 'k' };
const pic = (n: number) => `https://piggybank.cards/api/social-media/p${n}`;
const three = { ...post, format: 'image', mediaType: 'image' as const, mediaUrl: pic(1), more: [{ url: pic(2), type: 'image' as const }, { url: pic(3), type: 'image' as const }] };
interface Seen { m: string; u: string; b: string }
/** Answers by the first rule whose text is in "METHOD url body"; keeps what was sent. */
function rec(rules: Array<[string, unknown, number?]>) {
  const seen: Seen[] = [];
  const f = (async (u: string, i?: RequestInit) => {
    const b = i?.body instanceof URLSearchParams ? decodeURIComponent(i.body.toString().replace(/\+/g, ' ')) : typeof i?.body === 'string' ? i.body : '';
    seen.push({ m: i?.method ?? 'GET', u, b });
    const r = rules.find(([k]) => `${i?.method ?? 'GET'} ${u} ${b}`.includes(k));
    if (!r) throw new Error(`no answer recorded for ${u}`);
    const v = typeof r[1] === 'function' ? (r[1] as () => unknown)() : r[1];
    return v instanceof Uint8Array ? new Response(Buffer.from(v)) : new Response(JSON.stringify(v), { status: r[2] ?? 200 });
  }) as unknown as typeof fetch;
  return { f, seen };
}
const ids = (p: string) => { let n = 0; return () => ({ id: `${p}${++n}` }); };

test('a thread on X: each post answers the one before it', async () => {
  let n = 0; const { f, seen } = rec([['/tweets', () => ({ data: { id: String(++n) } })]]);
  assert.deepEqual(await xAdapter({ X_USER_TOKEN: 't' }, f)!.publish({ ...post, thread: ['Second.', 'Third.'] }), { postId: '1', url: 'https://x.com/i/web/status/1' });
  assert.deepEqual(seen.map((s) => JSON.parse(s.b)), [{ text: 'First post.' }, { text: 'Second.', reply: { in_reply_to_tweet_id: '1' } }, { text: 'Third.', reply: { in_reply_to_tweet_id: '2' } }]);
});
test('a thread that stops half way is reported as out, with what is missing, so it is never sent twice', async () => {
  const { f } = rec([['Second', { title: 'Forbidden' }, 403], ['/tweets', { data: { id: '1' } }]]);
  const r = await xAdapter({ X_USER_TOKEN: 't' }, f)!.publish({ ...post, thread: ['Second.', 'Third.'] });
  assert.equal(r.postId, '1'); assert.match(r.problem!, /Post 2 of 3 in the thread was not sent/);
});
test('several pictures: X in one post, Telegram as an album, Instagram and Threads as a carousel, Facebook attached', async () => {
  let k = 0;
  const x = rec([['/tweets', { data: { id: '9' } }], ['/media/upload', () => ({ data: { id: `m${++k}` } })], ['social-media', Uint8Array.from([0xff, 0xd8, 0xff])]]);
  await xAdapter({ X_USER_TOKEN: 't' }, x.f)!.publish(three);
  assert.deepEqual(JSON.parse(x.seen.at(-1)!.b).media, { media_ids: ['m1', 'm2', 'm3'] });

  const t = rec([['sendMediaGroup', { ok: true, result: [{ message_id: 5, chat: { username: 'pig' } }, { message_id: 6 }, { message_id: 7 }] }]]);
  assert.equal((await telegramChannel({ TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHANNEL_ID: '@pig' }, t.f)!.publish(three)).url, 'https://t.me/pig/5');
  const album = JSON.parse(t.seen[0]!.b).media; assert.equal(album.length, 3); assert.equal(album[0].caption, 'First post.'); assert.equal(album[1].caption, undefined);

  const ig = rec([['status_code', { status_code: 'FINISHED' }], ['media_publish', { id: 'live' }], ['/media ', ids('c')]]);
  assert.equal((await metaAdapter('instagram', { META_IG_TOKEN: 't', META_IG_USER_ID: '1' }, ig.f)!.publish(three)).postId, 'live');
  assert.ok(ig.seen.filter((s) => s.b.includes('is_carousel_item=true')).length === 3 && ig.seen.some((s) => s.b.includes('media_type=CAROUSEL') && s.b.includes('children=c1,c2,c3')));

  const th = rec([['status', { status: 'FINISHED' }], ['threads_publish', { id: 'live' }], ['/threads ', ids('c')]]);
  await metaAdapter('threads', { THREADS_TOKEN: 't', THREADS_USER_ID: '9' }, th.f)!.publish(three);
  assert.ok(th.seen.some((s) => s.b.includes('media_type=CAROUSEL') && s.b.includes('children=c1,c2,c3') && s.b.includes('text=First post.')));

  const fb = rec([['/feed', { id: 'page_1' }], ['/photos', ids('ph')]]);
  assert.equal((await metaAdapter('facebook', { META_PAGE_TOKEN: 't', META_PAGE_ID: '2' }, fb.f)!.publish(three)).postId, 'page_1');
  assert.ok(fb.seen.at(-1)!.b.includes('attached_media[2]={"media_fbid":"ph3"}') && fb.seen[0]!.b.includes('published=false'));
});
test('Telegram sends one picture or video with its text, and a long text as its own message', async () => {
  const t = rec([['bott/', { ok: true, result: { message_id: 1, chat: {} } }]]), a = telegramChannel({ TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHANNEL_ID: '@pig' }, t.f)!;
  await a.publish({ ...three, more: [] }); await a.publish({ ...three, more: [], mediaType: 'video', format: 'video' }); await a.publish({ ...three, more: [], text: 'x'.repeat(1100) });
  assert.deepEqual(t.seen.map((s) => s.u.split('/').pop()), ['sendPhoto', 'sendVideo', 'sendPhoto', 'sendMessage']);
  assert.equal(JSON.parse(t.seen[0]!.b).caption, 'First post.'); assert.equal(JSON.parse(t.seen[2]!.b).caption, undefined);
});
test('a file the platform could not read stops the post', async () => {
  const { f, seen } = rec([['status', { status: 'ERROR', error_message: 'FAILED_DOWNLOADING_VIDEO' }], ['/threads ', { id: 'c1' }]]);
  await assert.rejects(metaAdapter('threads', { THREADS_TOKEN: 't', THREADS_USER_ID: '9' }, f)!.publish({ ...three, more: [], mediaType: 'video' }), /could not read the file: FAILED_DOWNLOADING_VIDEO/);
  assert.ok(!seen.some((s) => s.u.includes('threads_publish')));
});
test('X mentions are read from the newest one seen, ours are left out, and a reply names the mention', async () => {
  const { f, seen } = rec([['/users/me', { data: { id: '10' } }], ['/mentions', { data: [{ id: '101', text: '@pig how much?', author_id: '20', conversation_id: '99' }, { id: '102', text: 'ours', author_id: '10' }], includes: { users: [{ id: '20', username: 'fan' }] }, meta: { result_count: 2 } }], ['/tweets', { data: { id: '103' } }]]);
  const a = xAdapter({ X_USER_TOKEN: 't' }, f)!;
  assert.deepEqual(await a.inbox!({ posts: [], since: '100' }), [{ externalId: '101', kind: 'comment', author: 'fan', body: '@pig how much?', postId: '99' }]);
  assert.ok(seen[1]!.u.includes('/users/10/mentions') && seen[1]!.u.includes('since_id=100'));
  assert.deepEqual(await a.reply!({ externalId: '101', kind: 'comment', author: 'fan', postId: null }, 'Hello'), { id: '103' });
  assert.deepEqual(JSON.parse(seen.at(-1)!.b), { text: 'Hello', reply: { in_reply_to_tweet_id: '101' } });
});
test('comments on Instagram, Facebook and Threads are read per post and answered with the documented calls', async () => {
  const ig = rec([['/1?', { username: 'pig' }], ['/m1/comments', { data: [{ id: 'k1', text: 'Nice', username: 'fan' }, { id: 'k2', text: 'Thanks', username: 'pig' }] }], ['/gone/comments', { error: {} }, 400], ['/k1/replies', { id: 'r1' }]]);
  const a = metaAdapter('instagram', { META_IG_TOKEN: 't', META_IG_USER_ID: '1' }, ig.f)!;
  assert.deepEqual(await a.inbox!({ posts: ['gone', 'm1'] }), [{ externalId: 'k1', kind: 'comment', author: 'fan', body: 'Nice', postId: 'm1' }]);
  await a.reply!({ externalId: 'k1', kind: 'comment', author: 'fan', postId: 'm1' }, 'Hi'); assert.ok(ig.seen.at(-1)!.b.includes('message=Hi'));
  await assert.rejects(a.inbox!({ posts: ['gone'] }), /400/);
  await assert.rejects(a.reply!({ externalId: 'k1', kind: 'dm', author: 'fan', postId: null }, 'Hi'), /own app/);

  const fb = rec([['/2_1/comments', { data: [{ id: '2_1_5', message: 'Hey', from: { id: '77', name: 'Fan' } }, { id: '2_1_6', message: 'ours', from: { id: '2', name: 'Pig' } }] }], ['/2_1_5/comments', { id: 'r' }]]);
  const b = metaAdapter('facebook', { META_PAGE_TOKEN: 't', META_PAGE_ID: '2' }, fb.f)!;
  assert.deepEqual((await b.inbox!({ posts: ['2_1'] })).map((i) => i.body), ['Hey']);
  await b.reply!({ externalId: '2_1_5', kind: 'comment', author: 'Fan', postId: '2_1' }, 'Hi'); assert.equal(fb.seen.at(-1)!.m, 'POST');

  const th = rec([['/t1/conversation', { data: [{ id: 'q1', text: 'How?', username: 'fan', is_reply_owned_by_me: false }, { id: 'q2', text: 'ours', username: 'pig', is_reply_owned_by_me: true }] }], ['threads_publish', { id: 'r' }], ['/threads ', { id: 'c' }]]);
  const c = metaAdapter('threads', { THREADS_TOKEN: 't', THREADS_USER_ID: '9' }, th.f)!;
  assert.deepEqual((await c.inbox!({ posts: ['t1'] })).map((i) => i.externalId), ['q1']);
  await c.reply!({ externalId: 'q1', kind: 'comment', author: 'fan', postId: 't1' }, 'Hi'); assert.ok(th.seen.at(-2)!.b.includes('reply_to_id=q1'));
});
test('the Threads token is renewed, and an answer without a token is refused', async () => {
  const { f, seen } = rec([['refresh_access_token', { access_token: 'new-long-token', token_type: 'bearer', expires_in: 5183944 }]]);
  const r = await refreshThreadsToken('old-token', f);
  assert.equal(r.token, 'new-long-token'); assert.ok(Date.parse(r.expiresAt) > Date.now() + 59 * 86_400_000); assert.ok(seen[0]!.u.includes('grant_type=th_refresh_token'));
  await assert.rejects(refreshThreadsToken('old', rec([['refresh', {}]]).f), /no new token/);
});
