// The investor sign-in token inside a pasted link (or the token itself). Pure, so it is unit tested without the server.
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
export function linkTokenOf(v: string): string | null {
  const m = /\/investor\/in\/([A-Za-z0-9_-]{43})(?:[/?#]|$)/.exec(v.trim());
  const t = m?.[1] ?? v.trim();
  return TOKEN.test(t) ? t : null;
}
export const isInvestorToken = (t: string): boolean => TOKEN.test(t);
