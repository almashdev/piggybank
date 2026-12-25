import 'server-only';
import { randomToken, sha256hex } from '@/lib/crypto/enc';
import { PASSKEY_ALGS, type Rp } from '@/lib/auth/webauthn';
import { env } from '@/lib/server/env';

// The site's side of a passkey: which website it is for and a fresh challenge. The database keeps the challenge's hash and
// lets it be used once (0069).
export const rp = (): Rp => ({ id: new URL(env.origin()).hostname, origin: env.origin() });
export function newChallenge(): { challenge: string; hash: string } { const challenge = randomToken(32); return { challenge, hash: sha256hex(challenge) }; }
export interface Begun { user: string; name: string; have: Array<{ id: string }> }
export interface CreateOptions { challenge: string; rpId: string; user: string; name: string; algs: number[]; have: string[] }
export const createOptions = (challenge: string, b: Begun): CreateOptions => ({ challenge, rpId: rp().id, user: b.user, name: b.name, algs: [...PASSKEY_ALGS], have: b.have.map((k) => k.id) });
