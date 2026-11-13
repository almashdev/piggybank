import { hmacHex, safeEqual } from '../crypto/enc.ts';

// The staff session cookie: the random session id, signed with HMAC so a guessed or altered value is refused
// before any database read. Name __Host-pb_staff: HttpOnly, Secure, SameSite=Lax, path /, no domain.
export const COOKIE = '__Host-pb_staff';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const signSid = (secret: string, sid: string) => `${sid}.${hmacHex(secret, `sid:${sid}`)}`;

export function readSid(secret: string, value: string | undefined | null): string | null {
  if (!value || !secret) return null;
  const i = value.lastIndexOf('.');
  if (i < 0) return null;
  const sid = value.slice(0, i);
  if (!UUID.test(sid)) return null;
  return safeEqual(value.slice(i + 1), hmacHex(secret, `sid:${sid}`)) ? sid : null;
}

export const cookieOptions = { httpOnly: true, secure: true, sameSite: 'lax' as const, path: '/', maxAge: 12 * 3600 };
