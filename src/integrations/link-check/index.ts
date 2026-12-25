// Fetch one public web page that a person typed in (the weekly look at a backlink). The address is somebody's text, so it is
// treated as hostile: http or https on the usual port only, no sign-in details in it, every address the name resolves to must be
// public, the connection goes to the very address that was checked (a second lookup cannot swap it), every redirect is checked
// again, and the answer is cut off by time and size. Pure except for the two injected calls, so the rules are unit tested.
import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';

export class UnsafeUrl extends Error {}
export interface Page { status: number; body: string; url: string }
interface Raw { status: number; location: string | null; body: string }
export type Resolve = (host: string) => Promise<string[]>;
export type Request = (u: URL, ip: string) => Promise<Raw>;

const v4 = (ip: string): number => ip.split('.').reduce((n, p) => n * 256 + Number(p), 0);
const NETS: ReadonlyArray<readonly [string, number]> = [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]];
/** Only an address anybody on the internet could reach. IPv6: the global range alone, without the parts that carry an IPv4 address. */
export function isPublicIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) { const n = v4(ip); return !NETS.some(([net, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(v4(net) / 2 ** (32 - bits))); }
  if (kind !== 6) return false;
  const a = ip.toLowerCase().split('%')[0]!;
  if (a.includes('.')) return false;
  const first = parseInt(a.split(':')[0] || '0', 16);
  if (first < 0x2000 || first > 0x3fff) return false;
  return !/^(2001:0?:|2001::|2001:0{1,4}:|2001:db8:|2002:|2001:1[0-9a-f]:|2001:2[0-9a-f]:|3fff:)/.test(a);
}
export function checkUrl(raw: string): URL {
  let u: URL;
  try { u = new URL(raw); } catch { throw new UnsafeUrl('That is not a web address'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new UnsafeUrl('Only web pages are looked at');
  if (u.username || u.password) throw new UnsafeUrl('An address with sign-in details is not looked at');
  if (u.port) throw new UnsafeUrl('Only the usual web port is looked at');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) ? !isPublicIp(host) : !/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/i.test(host) || /\.(local|localhost|internal|intranet|lan|home|corp|arpa|onion)$/i.test(host)) throw new UnsafeUrl('That address is not a public website');
  return u;
}

const MAX = 1_500_000, WAIT = 12_000;
const request: Request = (u, ip) => new Promise((done, fail) => {
  const lib = u.protocol === 'https:' ? https : http;
  const r = lib.request(u, { method: 'GET', agent: false, timeout: WAIT, headers: { 'user-agent': 'Mozilla/5.0 (compatible; link check)', accept: 'text/html,application/xhtml+xml', 'accept-encoding': 'identity' },
    // the checked address, never a new lookup; the name stays in the certificate check and the Host header
    lookup: (_h, o, cb) => { const family = isIP(ip); if (o.all) (cb as unknown as (e: null, a: Array<{ address: string; family: number }>) => void)(null, [{ address: ip, family }]); else (cb as (e: null, a: string, f: number) => void)(null, ip, family); } }, (res) => {
    const chunks: Buffer[] = []; let size = 0;
    const end = () => { clearTimeout(stop); done({ status: res.statusCode ?? 0, location: res.headers.location ?? null, body: Buffer.concat(chunks).toString('utf8') }); };
    res.on('data', (c: Buffer) => { size += c.length; if (size > MAX) { end(); r.destroy(); } else chunks.push(c); });
    res.on('end', end); res.on('error', fail);
  });
  const stop = setTimeout(() => { r.destroy(new Error('The site took too long')); }, WAIT);
  r.on('timeout', () => r.destroy(new Error('The site took too long')));
  r.on('error', (e) => { clearTimeout(stop); fail(e); }); r.end();
});
const resolve: Resolve = async (host) => (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);

export async function fetchPublicPage(raw: string, d: { resolve?: Resolve; request?: Request } = {}): Promise<Page> {
  let u = checkUrl(raw);
  for (let hop = 0; hop < 5; hop++) {
    const host = u.hostname.replace(/^\[|\]$/g, ''), ips = isIP(host) ? [host] : await (d.resolve ?? resolve)(host);
    if (!ips.length || !ips.every(isPublicIp)) throw new UnsafeUrl('That name points inside a private network');
    const r = await (d.request ?? request)(u, ips[0]!);
    if (r.status >= 300 && r.status < 400 && r.location) { u = checkUrl(new URL(r.location, u).href); continue; }
    return { status: r.status, body: r.body, url: u.href };
  }
  throw new UnsafeUrl('The address keeps sending visitors on');
}

export type LinkState = 'ok' | 'no_link' | 'gone' | 'error' | 'refused';
/** What one look at the page means. A site that is down, slow or blocks us says nothing about the link. */
export function readLink(p: Page, host: string): { state: LinkState; note: string } {
  if (p.status === 404 || p.status === 410) return { state: 'gone', note: 'The page is not there any more.' };
  if (p.status < 200 || p.status > 299) return { state: 'error', note: `The site answered ${p.status}. It is tried again next week.` };
  const h = host.replace(/^www\./, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // two bounded steps: the page is somebody else's, and one pattern over the whole of it can be made to run for minutes
  const re = new RegExp(`\\bhref\\s*=\\s*["']?https?://(?:www\\.)?${h}(?=[/"'?#\\s>])`, 'i');
  const tag = (p.body.match(/<a\b[^<>]{0,2000}>/gi) ?? []).find((t) => re.test(t));
  if (!tag) return { state: 'no_link', note: p.body.toLowerCase().includes(host.replace(/^www\./, '').toLowerCase()) ? 'The page names the site without a link.' : 'The page has no link to the site.' };
  return { state: 'ok', note: /\brel\s*=\s*["']?[^"'>]*(nofollow|sponsored|ugc)/i.test(tag) ? 'The link is there, marked as not followed.' : 'The link is there.' };
}
