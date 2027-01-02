import { askRow } from '@almash/kit/native-app/row-first';
import { accountTab, screenFor } from './account.ts';
import { investorToken, partnerLink } from './admin-form.ts';
import { tapTab, tapTarget } from './pushTap.ts';
import { routeFor as publicRoute } from './routes.ts';
import { TITLES } from './titles.ts';

// Every way into the app from outside goes through here: a link in an email or the bot, a tapped alert, a shortcut on the
// icon, the widget. One address gives one place (pure). App.tsx holds the place until the app is ready and unlocked, asks for
// the sign-in it needs, and then opens it.
export type Place =
  | { k: 'verify'; t: string } | { k: 'email'; t: string; stop?: true }
  | { k: 'go'; portal: 'explore' | 'card' | 'team' | 'admin' | 'investor'; tab: string; name?: string; params?: Record<string, unknown> }
  | { k: 'investor'; link: string } | { k: 'freeze' } | { k: 'sign-in' };
const T = /^[A-Za-z0-9_-]{20,80}$/;

/** The site path of an address: https://piggybank.cards/fees, piggybank://fees and /fees all give /fees. Null for any other site. */
export function sitePath(url: string): string | null {
  const m = /^(?:https:\/\/(?:www\.)?piggybank\.cards(?=[/?#]|$)|piggybank:\/\/)?(\/?[^#]*)/.exec(url);
  if (!m || /^[a-z][a-z0-9+.-]*:/i.test(m[1]!)) return null;
  const p = m[1]!.startsWith('/') ? m[1]! : `/${m[1]!}`;
  return p.startsWith('//') ? null : p;
}
export function placeOf(url: string | null | undefined): Place | null {
  if (!url) return null;
  const p = sitePath(url);
  if (p === null) return null;
  askRow(p);   // an alert's ?on=<id>: the lists of that page begin with that row
  const path = p.split('?')[0]!.replace(/\/+$/, '') || '/', q = new URLSearchParams(p.split('?')[1] ?? ''), t = q.get('t') ?? '';
  if (path === '/account/verify' || path === '/verify') return T.test(t) ? { k: 'verify', t } : { k: 'sign-in' };
  if (path === '/account/email' && T.test(q.get('stop') ?? '')) return { k: 'email', t: q.get('stop')!, stop: true };
  if (path === '/account/email') return T.test(t) ? { k: 'email', t } : { k: 'go', portal: 'card', tab: 'more', name: 'Settings' };
  if (path === '/account/confirm') return T.test(t) ? { k: 'go', portal: 'card', tab: 'card', name: 'AccountConfirm', params: { t } } : null;
  if (path === '/shortcut/freeze') return { k: 'freeze' };
  if (path === '/account/sign-in' || path.startsWith('/account/sign-in/') || path === '/account/recover') return { k: 'sign-in' };
  if (path === '/account' || path === '/app') return { k: 'go', portal: 'card', tab: 'card' };
  if (path === '/account/more') return { k: 'go', portal: 'card', tab: 'more' };
  if (path.startsWith('/account/')) { const s = screenFor(p); return s ? { k: 'go', portal: 'card', ...inTab(s) } : { k: 'go', portal: 'card', tab: 'card' }; }
  if (path.startsWith('/investor/in/')) return investorToken(path) ? { k: 'investor', link: `https://piggybank.cards${path}` } : null;
  const doc = /^\/investor\/read\/([a-z0-9-]{1,40})$/.exec(path);
  if (doc) return { k: 'go', portal: 'investor', tab: 'documents', name: 'InvestorRead', params: { slug: doc[1]! } };
  if (path === '/investor' || path.startsWith('/investor/')) return { k: 'go', portal: 'investor', tab: path === '/investor/documents' ? 'documents' : path === '/investor/updates' ? 'updates' : 'home' };
  if (path.startsWith('/partners/')) { const l = partnerLink(path); return l ? { k: 'go', portal: 'explore', tab: 'more', name: 'PartnersItemItem', params: { code: l.code, secret: l.key } } : null; }
  if (path === '/admin') return { k: 'go', portal: 'admin', tab: 'overview' };
  if (path === '/admin/agents') return placeOf('/staff/agents');   // one page for both portals
  const paper = /^\/admin\/deck\/([a-z0-9-]{1,40})$/.exec(path);
  if (paper) return { k: 'go', portal: 'admin', tab: 'overview', name: 'AdminDeck', params: { slug: paper[1]! } };
  if (path.startsWith('/admin/')) { const name = adminScreen(path), params = Object.fromEntries(q); return name ? { k: 'go', portal: 'admin', tab: 'overview', name, ...(q.size ? { params } : {}) } : { k: 'go', portal: 'team', tab: 'today', name: 'StaffAlerts', params: {} }; }
  if (path === '/staff') return { k: 'go', portal: 'team', tab: 'today' };
  if (/^\/staff\//.test(path)) { const r = tapTarget(p), tab = tapTab(p); return { k: 'go', portal: 'team', tab, ...(r && (r.name !== TAB_ROOT[tab] || Object.keys(r.params).length) ? { name: r.name, params: r.params } : {}) }; }
  if (/^\/(api|go|r|sign-in|fake-issuer|widget|internal)(\/|$)/.test(path)) return null;
  if (path === '/') return { k: 'go', portal: 'explore', tab: 'home' };
  const r = publicRoute(p);
  return r.kind === 'screen' ? { k: 'go', portal: 'explore', tab: 'home', name: r.name, params: r.params } : null;
}
/** /admin/self-healing is the screen AdminSelfHealing: every Admin page follows that rule. What the address asks for (?view=) goes to the screen. */
const adminScreen = (path: string): string | null => { const n = `Admin${path.slice(7).split(/[/-]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('')}`; return n in TITLES ? n : null; };
const TAB_ROOT: Record<string, string> = { today: 'Staff', inbox: 'StaffInbox', chat: 'StaffChat', leads: 'StaffLeads', more: 'More' };
/** A customer screen in the tab it belongs to; a tab's own first screen needs no page on top. */
function inTab(s: { name: string; params: Record<string, string> }): { tab: string; name?: string; params?: Record<string, unknown> } {
  const { tab, root } = accountTab(s.name);
  return root && Object.keys(s.params).length === 0 ? { tab } : { tab, name: s.name, params: s.params };
}
