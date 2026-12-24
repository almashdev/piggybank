import { randomBytes } from 'node:crypto';
import { sha256hex } from '../crypto/enc.ts';

// Ten one-time recovery codes, shown once at enrolment and stored only as SHA-256 hashes.
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';

export function newRecoveryCodes(n = 10): string[] {
  return Array.from({ length: n }, () => {
    const b = randomBytes(10);
    const s = Array.from(b, (x) => ALPHA[x % ALPHA.length]).join('');
    return `${s.slice(0, 5)}-${s.slice(5, 10)}`;
  });
}

/** Typed codes are matched without case, spaces or dashes. */
export const normaliseRecovery = (code: string) => code.toLowerCase().replace(/[\s-]/g, '');
export const hashRecovery = (code: string) => sha256hex(`pb-recovery:${normaliseRecovery(code)}`);

/** A cardholder's recovery code as the database hashed it: groups of 5 with dashes (20 characters, or 10 for the codes
 *  made before December 2026). Null when it cannot be one. */
export function holderRecoveryCode(raw: string): string | null {
  const s = raw.toLowerCase().replace(/[^0-9a-z]/g, '');
  return /^([0-9a-f]{10}|[0-9a-f]{20})$/.test(s) ? s.match(/.{5}/g)!.join('-') : null;
}
