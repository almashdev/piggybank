// The store app shell (apps/piggybank): how the site recognises it, and the files that tie the app to the domain.
// ported from the platform store app's native/shell helpers, cut to what this brand uses (no camera, no location).
export const APP_ID = 'cards.piggybank.app';
/** The user agent token the app appends. Keep in step with apps/piggybank/capacitor.config.ts (APP_UA). */
export const APP_UA = 'PiggyBankApp/1';
export const isAppShell = (ua: string | null | undefined): boolean => !!ua && ua.includes(APP_UA);
export const appPlatform = (ua: string | null | undefined): 'ios' | 'android' | null => (!isAppShell(ua) ? null : / ios\b/.test(ua!.split(APP_UA)[1] ?? '') ? 'ios' : / android\b/.test(ua!.split(APP_UA)[1] ?? '') ? 'android' : null);

/** Paths that open in the app when it is installed (universal links, app links): the account, the investor and partner links
 *  and the public pages. A name ending in /* is everything under it. The Android filters in apps/piggybank-native/app.json hold the
 *  same list (shell.test.ts compares them). Never here: /api, /go, /r, /sign-in, /staff, /admin (invitations and resets finish in the browser), /fake-issuer (the issuer's page opens in its own frame). */
export const APP_PATHS = ['/app', '/account', '/account/*', '/investor', '/investor/*', '/partners/*', '/call/*',
  '/how-it-works', '/fees', '/faq', '/in', '/in/*', '/transparency', '/status', '/about', '/guide', '/guides', '/guides/*', '/answers', '/answers/*', '/spend', '/spend/*', '/crypto', '/crypto/*', '/crypto-list/*', '/compare', '/compare/*',
  '/alternatives/*', '/top-up/*', '/reviews', '/contact', '/play', '/careers', '/careers/*', '/legal/*', '/unsubscribe', '/search', '/tiers', '/vault', '/non-kyc-crypto-card', '/virtual-crypto-card', '/crypto-debit-card', '/physical-card', '/licensing', '/concierge', '/refer', '/rewards-terms', '/cardholder-terms',
  '/freeze-policy', '/support', '/delete-account'] as const;

/** apple-app-site-association for the given Apple team id (10 letters and digits), or null when it is not set. */
export function appleAssociation(teamId: string | undefined): Record<string, unknown> | null {
  if (!teamId || !/^[A-Z0-9]{10}$/.test(teamId)) return null;
  const app = `${teamId}.${APP_ID}`;
  return { applinks: { details: [{ appIDs: [app], components: APP_PATHS.map((p) => ({ '/': p })) }] }, webcredentials: { apps: [app] } };
}
/** assetlinks.json for the given signing certificate fingerprints (SHA-256, colon separated), or null when none is valid. */
export function androidAssetLinks(fingerprints: string | undefined): Array<Record<string, unknown>> | null {
  const list = (fingerprints ?? '').split(',').map((f) => f.trim().toUpperCase()).filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
  if (!list.length) return null;
  return [{ relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'], target: { namespace: 'android_app', package_name: APP_ID, sha256_cert_fingerprints: list } }];
}
