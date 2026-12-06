import 'server-only';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { safeKey, s3Store, type Store } from '@almash/kit/src/storage/s3.ts';

// The private file store: an S3-compatible private bucket when STORAGE_ENDPOINT is set (its own bucket, its own keys),
// otherwise files on this server's disk under PB_FILES_DIR (backed up by pb-files-backup). Never public: every file is
// served by the app after a permission check. Keys are built by the server (kit storageKey), never from a file name.
function diskStore(root: string): Store {
  const at = (k: string) => join(root, safeKey(k));
  return {
    async put(k, body, contentType) { await mkdir(dirname(at(k)), { recursive: true }); await writeFile(at(k), body, { mode: 0o600 }); await writeFile(`${at(k)}.type`, contentType, { mode: 0o600 }); },
    async get(k) { try { return { body: new Uint8Array(await readFile(at(k))), contentType: (await readFile(`${at(k)}.type`, 'utf8')).trim() }; } catch { return null; } },
    async delete(k) { await rm(at(k), { force: true }); await rm(`${at(k)}.type`, { force: true }); }
  };
}
let cached: Store | null = null;
export function fileStore(): Store {
  if (cached) return cached;
  const e = process.env;
  cached = e.STORAGE_ENDPOINT && e.STORAGE_BUCKET && e.STORAGE_ACCESS_KEY_ID && e.STORAGE_SECRET_ACCESS_KEY
    ? s3Store({ endpoint: e.STORAGE_ENDPOINT, bucket: e.STORAGE_BUCKET, accessKeyId: e.STORAGE_ACCESS_KEY_ID, secretAccessKey: e.STORAGE_SECRET_ACCESS_KEY, region: e.STORAGE_REGION })
    : diskStore(e.PB_FILES_DIR || join(process.cwd(), '.data', 'files'));
  return cached;
}
/** A stored file as a download: no sniffing, no framing, never cached, never indexed. */
export function fileResponse(f: { body: Uint8Array; contentType: string }, name: string): Response {
  return new Response(Buffer.from(f.body), { headers: { 'content-type': f.contentType, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex',
    'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': `attachment; filename="${name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 60)}"` } });
}
