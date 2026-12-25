// The account pages a link from Telegram may open: a list, so a changed address in a link leads nowhere else.
const ID = '[0-9a-f-]{36}';
const PATH = new RegExp(`^/account(/(cards(/${ID}(/reveal)?|/physical)?|topup|transactions(/${ID})?|rewards|tier|referral|cases|more|updates|spending|statement|security|settings|concierge|subscriptions|confirm))?$`);
/** The page to open, or /account when the address is not on the list. A query keeps plain values only. */
export function accountPath(to: unknown): string {
  if (typeof to !== 'string' || to.length > 200) return '/account';
  const [path, query, more] = to.split('?');
  if (more !== undefined || !PATH.test(path!)) return '/account';
  return query && /^[a-z0-9_]{1,20}=[A-Za-z0-9_-]{0,80}(&[a-z0-9_]{1,20}=[A-Za-z0-9_-]{0,80})*$/.test(query) ? `${path}?${query}` : path!;
}
/** A one-time signed link from the bot. The page is written plainly so a person can see where it leads. */
export const signedLink = (origin: string, token: string, to = '/account'): string => `${origin}/account/tg?t=${token}&to=${accountPath(to).replace(/&/g, '%26')}`;
/** The same page inside Telegram (it signs in with Telegram's own launch data, so the link itself carries nothing). */
export const appLink = (origin: string, to = '/account'): string => `${origin}/tg?to=${accountPath(to).replace(/&/g, '%26')}`;
/** Is this a page of the account (and not a public one)? */
export const isAccountLink = (path: string): boolean => /^\/account(\/(?!tg|verify|email|recover|sign-in)|\?|$)/.test(path);
