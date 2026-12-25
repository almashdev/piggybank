import { whenUtc } from '@/lib/dates';
import { StaffBugReport, StaffGuide } from '@/features/guide-me/Help';
import Link from 'next/link';
import { Suspense, type CSSProperties, type ReactNode } from 'react';
import { PageSeen } from '@almash/kit/alerts/seen';
import { ActionForm, Live } from '@/components/client';
import { ToastHost } from '@/components/toast';
import { seeAlerts } from '@/server/actions/alert-opened';
import { act } from '@/server/actions/portal';
import { signOutAction } from '@/app/sign-in/actions';
import { isAdmin, read, type Session } from '@/lib/server/session';
import { settle } from '@/lib/settle';
import { DeskKeys } from './DeskKeys';
import { longestWord } from './figure';
import { menuFor } from './menu';
import { PortalMenu } from './PortalMenu';
import { WhatsNew } from '@/features/whats-new/WhatsNew';
import { PortalSound } from './PortalSound';
import { FileTray } from '@/features/uploads/Trays';
import { SignOutForm } from '@/features/uploads/SignOutForm';
import { GROWTH_HOME } from '@/features/growth/role';

/** One shell for the staff portal and the Admin portal: the same pages for every role, Admin adds its own entries (menu.ts). */
export async function PortalShell({ s, children }: { s: Session; children: ReactNode }) {
  const counts = s.role === 'growth' ? {} : await settle(read<Record<string, number>>('staff', 'menu_counts'), {}, 'menu counts');
  return (
    <div className="portal"><ToastHost /><FileTray as="staff" user={s.staff_id} />
      <aside className="side">
        <div className="side__top"><Link className="logo" href={s.role === 'growth' ? GROWTH_HOME : '/staff'}><b>Piggy</b>Bank<i /></Link><DeskKeys /></div>
        <PortalMenu groups={menuFor(s.role)} counts={counts} who={`${s.name} · ${s.role.replace('_', ' ')}`}>
          {s.role !== 'growth' && <StaffGuide role={s.role} admin={isAdmin(s)} />}<WhatsNew /><StaffBugReport /><PortalSound />
          <SignOutForm as="staff" action={signOutAction} small />
        </PortalMenu>
      </aside>
      <main className="main" id="main">{children}</main>
      {s.role !== 'growth' && <Suspense fallback={null}><PageSeen seen={seeAlerts} /></Suspense>}
    </div>
  );
}

export function Head({ title, purpose, topics, children }: { title: string; purpose: string; topics?: string[]; children?: ReactNode }) {
  return (<header><h1>{title}</h1><p className="purpose">{purpose}</p>{children}{topics && <Live topics={topics} />}</header>);
}
export const when = (iso: unknown): string => (typeof iso === 'string' ? whenUtc(iso) : '');
export const Badge = ({ s }: { s: string | null | undefined }) => (s ? <span className={`badge badge--${s}`}>{s.replace(/_/g, ' ')}</span> : null);
/** How long someone has waited: "12 min", "3 h", "2 days". */
export const waited = (iso: string | null | undefined): string => { if (!iso) return ''; const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? `${m} min` : m < 2880 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} days`; };

export interface Col<T> { label: string; cell: (r: T) => ReactNode }
export function Table<T>({ rows, cols, empty, rowKey }: { rows: T[]; cols: Array<Col<T>>; empty: string; rowKey: (r: T) => string }) {
  if (!rows.length) return <div className="scroll"><p className="empty">{empty}</p></div>;
  // on a phone each row is a card: every cell carries its column's name (team.css)
  return (<div className="scroll scroll--rows" tabIndex={0} role="group" aria-label={`Table: ${cols.map((c) => c.label).filter(Boolean).join(', ')}`}><table className="tbl"><thead><tr>{cols.map((c) => <th key={c.label} scope="col">{c.label}</th>)}</tr></thead>
    <tbody>{rows.map((r) => <tr key={rowKey(r)} data-row>{cols.map((c) => <td key={c.label} data-label={c.label}><div className="cell">{c.cell(r)}</div></td>)}</tr>)}</tbody></table></div>);
}
export function Tabs({ base, name, value, options }: { base: string; name: string; value: string; options: Array<[string, string]> }) {
  return <nav className="tabs" aria-label="Filter">{options.map(([v, l]) => <Link key={v} href={`${base}?${name}=${v}`} aria-current={v === value ? 'page' : undefined}>{l}</Link>)}</nav>;
}
export function Tiles({ items }: { items: Array<{ k: string; v: ReactNode; href?: string; warn?: boolean }> }) {
  return <div className="tiles">{items.map((t) => {
    const cls = `tile${t.warn ? ' tile--warn' : ''}`, in_ = <><b style={{ '--n': longestWord(t.v) } as CSSProperties}>{t.v}</b><span>{t.k}</span></>;
    return t.href ? <Link key={t.k} className={cls} href={t.href}>{in_}</Link> : <div key={t.k} className={cls}>{in_}</div>;
  })}</div>;
}

/** Pink is for the main action of a card. What stops, hides, removes or puts off is a plain button. */
export const SECONDARY = /^(switch off|stop|pause|hide|remove|discard|decline|refuse|remind me|do not|close|cancel|withdraw|undo|reopen|release|tomorrow|take |post by hand|not done|exclude|let it earn|new private|send a test|suspend|reset)/i;
/** A door write as a form. Hidden values go in `set`; visible fields are the children. The database decides.
 *  `confirm`: a first press opens what will happen, with the fields and the final button inside it. */
export function Do({ tier = 'staff', name, path, set = {}, submit, done, children, inline = true, guide, confirm, quiet = SECONDARY.test(submit) }: { /** a plain button; by itself for the words that stop, hide or undo something */ quiet?: boolean; tier?: 'staff' | 'admin' | 'super'; name: string; path: string; set?: Record<string, string | number | boolean>; submit: string; done?: string; children?: ReactNode; inline?: boolean; guide?: string; confirm?: string }) {
  const form = (
    <ActionForm action={act} submit={confirm ? `Yes, ${submit.charAt(0).toLowerCase()}${submit.slice(1)}` : submit} className={inline && !confirm ? 'inline' : 'stack'} small={inline} guide={guide} quiet={quiet && !confirm}>
      <input type="hidden" name="_tier" value={tier} /><input type="hidden" name="_name" value={name} /><input type="hidden" name="_path" value={path} />{done && <input type="hidden" name="_done" value={done} />}
      {Object.entries(set).map(([k, v]) => <input key={k} type="hidden" name={typeof v === 'number' ? `n:${k}` : typeof v === 'boolean' ? `b:${k}` : k} value={String(v)} />)}
      {children}
    </ActionForm>
  );
  return confirm ? <details className="confirm"><summary className="btn btn--sm">{submit}</summary><div className="confirm__box"><p>{confirm}</p>{form}</div></details> : form;
}
