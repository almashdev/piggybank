import 'server-only';
import { verifyTurnstile } from '@almash/kit/src/security/turnstile.ts';
import { env } from '@/lib/server/env';

/** What a person reads when the bot check did not run: the fault is the check, never a box on the form (audit bug 7). */
export const CHECK_FAILED = 'The security check did not load. Reload the page and send again, or write to us in Telegram.';
/** Honeypot, then Turnstile when configured. Returns the sentence to show, or null when the form may go on. */
export async function formGuard(fd: FormData): Promise<string | null> {
  if (String(fd.get('website') ?? '') !== '') return 'Something went wrong. Try again.';
  const secret = env.turnstileSecret();
  // fail closed: in production a form is never accepted without a configured bot check
  if (!(await verifyTurnstile({ secret, token: String(fd.get('cf-turnstile-response') ?? ''), allowMissingSecret: process.env.NODE_ENV !== 'production' }))) return CHECK_FAILED;
  return null;
}
