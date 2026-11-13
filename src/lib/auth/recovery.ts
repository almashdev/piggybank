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
