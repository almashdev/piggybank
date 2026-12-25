import { safeNext as kitSafeNext } from '@almash/kit/src/security/safe-next.ts';

/** The one reader of a return path in this repo: a path on this site or the fallback. The answer itself is checked too,
 *  because a browser reads an address that starts with two slashes as another site. */
export function safeNext(raw: string | null | undefined, fallback = '/'): string {
  const path = kitSafeNext(raw, fallback);
  return /^\/(?![/\\])/.test(path) ? path : fallback;
}
