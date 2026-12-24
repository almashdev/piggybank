import { whenUtc } from '@/lib/dates';
import { StaffBugReport, StaffGuide } from '@/features/guide-me/Help';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ActionForm, Live } from '@/components/client';
import { act } from '@/server/actions/portal';
import { signOutAction } from '@/app/sign-in/actions';
import { isAdmin, type Session } from '@/lib/server/session';
import { PortalMenu } from './PortalMenu';
import { WhatsNew } from '@/features/whats-new/WhatsNew';
import { PortalSound } from './PortalSound';
import { GROWTH_HOME, GROWTH_MENU } from '@/features/growth/role';

const STAFF: Array<[string, string]> = [['/staff', 'Today'], ['/staff/leads', 'Leads'], ['/staff/inbox', 'Telegram inbox'], ['/staff/unanswered', 'Unanswered'], ['/staff/live-now', 'Live now'], ['/staff/chat', 'Website chat'], ['/staff/cardholders', 'Cardholders'], ['/staff/data-checks', 'Data checks'], ['/staff/cases', 'Cases'], ['/staff/disputes', 'Disputes'], ['/staff/shipments', 'Physical cards'], ['/staff/social', 'Social'], ['/staff/reviews', 'Reviews'], ['/staff/search', 'Search'], ['/staff/visitors', 'Visitors'], ['/staff/todos', 'To do'], ['/staff/alerts', 'Alerts'], ['/staff/activity', 'Activity'], ['/staff/notifications', 'My notifications'], ['/staff/guide', 'Guide'], ['/staff/academy', 'Academy'], ['/staff/bug-reports', 'Bug reports']];
const ADMIN: Array<[string, string]> = [['/admin', 'Overview'], ['/admin/cards', 'Cards'], ['/admin/social', 'Social'], ['/admin/status', 'Status page'], ['/admin/settings', 'Settings'], ['/admin/seo', 'SEO and facts'], ['/admin/emails', 'Emails'], ['/admin/concierge', 'Concierge'], ['/admin/money', 'Tax, codes and invoices'], ['/admin/accounting', 'Accounting'], ['/admin/books', 'Bills and rates'], ['/admin/profit', 'Profit'], ['/admin/licensing', 'Licensing'], ['/admin/referrals', 'Referral partners'], ['/admin/campaigns', 'Campaigns'], ['/admin/kpis', 'KPIs'], ['/admin/reports', 'Reports'], ['/admin/usage', 'Usage'], ['/admin/careers', 'Careers'], ['/admin/games', 'Prize game'], ['/admin/health', 'Health and owner steps'], ['/admin/self-healing', 'Self-healing'], ['/admin/audit', 'Audit log'], ['/admin/academy', 'Academy setup'], ['/admin/agreements', 'Staff agreements'], ['/admin/deck', 'Investor deck'], ['/admin/investors', 'Investors']];

/** One shell for the staff portal and the Admin portal: the same pages for every role, Admin adds its own section. */
export function PortalShell({ s, children }: { s: Session; children: ReactNode }) {
  return (
    <div className="portal">
      <aside className="side">
        <Link className="logo" href={s.role === 'growth' ? GROWTH_HOME : '/staff'}><b>Piggy</b>Bank<i /></Link>
        <p className="hint">{s.name} · {s.role.replace('_', ' ')}</p>
        <PortalMenu className="side-nav">
          {(s.role === 'growth' ? GROWTH_MENU : STAFF).map(([h, n]) => <Link key={h} href={h}>{n}</Link>)}
          {isAdmin(s) && <><Link href={GROWTH_HOME}>Growth desk</Link><strong>Admin</strong>{ADMIN.map(([h, n]) => <Link key={h} href={h}>{n}</Link>)}{s.role === 'super_admin' && <Link href="/admin/staff">Team</Link>}</>}
        </PortalMenu>
        {s.role !== 'growth' && <div style={{ marginTop: 16 }}><StaffGuide role={s.role} admin={isAdmin(s)} /></div>}
        <div style={{ marginTop: 8 }}><WhatsNew /></div>
        <div style={{ marginTop: 8 }}><StaffBugReport /></div>
        <div style={{ marginTop: 8 }}><PortalSound /></div>
        <form action={signOutAction} style={{ marginTop: 16 }}><button className="btn btn--sm" type="submit">Sign out</button></form>
      </aside>
      <main className="main" id="main">{children}</main>
    </div>
  );
}

export function Head({ title, purpose, topics, children }: { title: string; purpose: string; topics?: string[]; children?: ReactNode }) {
  return (<header><h1>{title}</h1><p className="purpose">{purpose}</p>{children}{topics && <Live topics={topics} />}</header>);
}
export const when = (iso: unknown): string => (typeof iso === 'string' ? whenUtc(iso) : '');
export const Badge = ({ s }: { s: string | null | undefined }) => (s ? <span className={`badge badge--${s}`}>{s.replace(/_/g, ' ')}</span> : null);

export interface Col<T> { label: string; cell: (r: T) => ReactNode }
export function Table<T>({ rows, cols, empty, rowKey }: { rows: T[]; cols: Array<Col<T>>; empty: string; rowKey: (r: T) => string }) {
  if (!rows.length) return <div className="scroll"><p className="empty">{empty}</p></div>;
  return (<div className="scroll" tabIndex={0} role="group" aria-label={`Table: ${cols.map((c) => c.label).join(", ")}`}><table className="tbl"><thead><tr>{cols.map((c) => <th key={c.label} scope="col">{c.label}</th>)}</tr></thead>
    <tbody>{rows.map((r) => <tr key={rowKey(r)}>{cols.map((c) => <td key={c.label}>{c.cell(r)}</td>)}</tr>)}</tbody></table></div>);
}
export function Tabs({ base, name, value, options }: { base: string; name: string; value: string; options: Array<[string, string]> }) {
  return <nav className="tabs" aria-label="Filter">{options.map(([v, l]) => <Link key={v} href={`${base}?${name}=${v}`} aria-current={v === value ? 'page' : undefined}>{l}</Link>)}</nav>;
}
export function Tiles({ items }: { items: Array<{ k: string; v: ReactNode; href?: string; warn?: boolean }> }) {
  return <div className="tiles">{items.map((t) => t.href ? <Link key={t.k} className={`tile${t.warn ? ' tile--warn' : ''}`} href={t.href}><b>{t.v}</b><span>{t.k}</span></Link> : <div key={t.k} className={`tile${t.warn ? ' tile--warn' : ''}`}><b>{t.v}</b><span>{t.k}</span></div>)}</div>;
}

/** A door write as a form. Hidden values go in `set`; visible fields are the children. The database decides. */
export function Do({ tier = 'staff', name, path, set = {}, submit, done, children, inline = true, guide }: { tier?: 'staff' | 'admin' | 'super'; name: string; path: string; set?: Record<string, string | number | boolean>; submit: string; done?: string; children?: ReactNode; inline?: boolean; guide?: string }) {
  return (
    <ActionForm action={act} submit={submit} className={inline ? 'inline' : 'stack'} small={inline} guide={guide}>
      <input type="hidden" name="_tier" value={tier} /><input type="hidden" name="_name" value={name} /><input type="hidden" name="_path" value={path} />{done && <input type="hidden" name="_done" value={done} />}
      {Object.entries(set).map(([k, v]) => <input key={k} type="hidden" name={typeof v === 'number' ? `n:${k}` : typeof v === 'boolean' ? `b:${k}` : k} value={String(v)} />)}
      {children}
    </ActionForm>
  );
}
