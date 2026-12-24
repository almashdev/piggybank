/** The origin of the issuer's page, or null when the address is not https (http is allowed only for a test server on this machine). */
export function frameOrigin(url: string): string | null {
  const m = /^(https:\/\/[a-z0-9.-]+(?::\d+)?|http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?)(?:[/?#]|$)/i.exec(url);
  return m ? m[1]!.toLowerCase() : null;
}
/** The frame never opens any other address. */
export const staysInFrame = (origin: string, next: string): boolean => next === 'about:blank' || frameOrigin(next) === origin;
