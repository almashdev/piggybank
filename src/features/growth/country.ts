/** The visitor's country from Cloudflare's request header. The server's own proxy removes both headers from anybody who is not
 *  Cloudflare (infra/caddy/Caddyfile), so both together mean Cloudflare set them. Unknown (XX) and Tor (T1) are no country. */
export function visitorCountry(h: Headers): string | null {
  const c = (h.get('cf-ipcountry') ?? '').toUpperCase();
  return h.get('cf-ray') && /^[A-Z]{2}$/.test(c) && c !== 'XX' ? c : null;
}
const names = new Intl.DisplayNames(['en-CA'], { type: 'region' });
export const countryName = (code: string): string => { try { return names.of(code) ?? code; } catch { return code; } };
