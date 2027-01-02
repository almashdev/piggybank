import 'server-only';
import { sesConfig, sha256Hex, sigV4 } from '@almash/kit/src/email/ses.ts';
import { s3Store } from '@almash/kit/src/storage/s3.ts';
import { listed, sweep, type Deps } from '@/features/mail-in/receive';
import { call } from '@/lib/db/repo';
import { env } from '@/lib/server/env';
import { fileStore } from './files';
import { publicSettings } from './public';

// Emails people send us: Amazon SES receives them, puts each in a private bucket and tells the topic. Off until both names are set.
const bare = (a: string) => (/<([^<>]+)>/.exec(a)?.[1] ?? a).trim().toLowerCase();
const where = () => { const ses = sesConfig((k) => process.env[k]), topic = process.env.SES_INBOUND_TOPIC_ARN ?? '', bucket = process.env.SES_INBOUND_BUCKET ?? ''; return ses && topic && bucket ? { ...ses, topic, bucket, endpoint: `https://s3.${ses.region}.amazonaws.com` } : null; };
export const mailInOn = (): boolean => !!where();

/** Everything receiving needs, or null while it is off. */
export async function mailInDeps(): Promise<Deps | null> {
  const w = where();
  if (!w) return null;
  const s = await publicSettings() as Record<string, unknown>;
  return { topic: w.topic, bucket: w.bucket, mail: s3Store(w), files: fileStore(), take: (p) => call('mail_in', { p }), ours: [bare(env.emailFrom()), bare(String(s.support_email ?? ''))].filter(Boolean), maxFileBytes: (Number(s.card_evidence_max_mb) || 10) * 1048576,
    confirm: async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(5000) }); if (!r.ok) throw new Error(`SNS answered ${r.status}`); } };
}

/** Once an hour: what a notice did not bring. */
export async function mailInSweep(): Promise<number> {
  const w = where(), d = await mailInDeps();
  if (!w || !d) return 0;
  return sweep(async () => {
    const all: ReturnType<typeof listed> = [];
    for (let page = 0; page < 20; page++) {   // what nobody can answer stays 30 days, so it can fill more than one page
      const last = all.at(-1)?.key, url = `${w.endpoint}/${w.bucket}?list-type=2&max-keys=1000${last ? `&start-after=${encodeURIComponent(last)}` : ''}`;
      const r = await fetch(url, { headers: await sigV4({ method: 'GET', url, region: w.region, service: 's3', accessKeyId: w.accessKeyId, secretAccessKey: w.secretAccessKey, headers: { 'x-amz-content-sha256': await sha256Hex('') } }), signal: AbortSignal.timeout(10_000) });
      if (!r.ok) throw new Error(`the email bucket answered ${r.status}`);
      const got = listed(await r.text());
      all.push(...got);
      if (got.length < 1000) break;
    }
    return all;
  }, d);
}
