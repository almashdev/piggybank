import 'server-only';
import { verifyTurnstile } from '@almash/kit/src/security/turnstile.ts';
import { env } from '@/lib/server/env';

/** Honeypot, then Turnstile when configured. Returns the sentence to show, or null when the form may go on. */
export async function formGuard(fd: FormData): Promise<string | null> {
  if (String(fd.get('website') ?? '') !== '') return 'Something went wrong. Try again.';
  const secret = env.turnstileSecret();
  // fail closed: in production a form is never accepted without a configured bot check
  if (!(await verifyTurnstile({ secret, token: String(fd.get('cf-turnstile-response') ?? ''), allowMissingSecret: process.env.NODE_ENV !== 'production' }))) return 'Tick the check box above the button, then send again.';
  return null;
}
