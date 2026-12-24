import { cloneElement, type ReactElement } from 'react';

/** One labelled field: the label and the control get the same id. */
export function F({ id, label, wide, hint, children }: { id: string; label: string; wide?: boolean; hint?: string; children: ReactElement<{ id?: string }> }) {
  return <div className={`field${wide ? ' wide' : ''}`}><label className="label" htmlFor={id}>{label}</label>{cloneElement(children, { id })}{hint && <p className="hint">{hint}</p>}</div>;
}
export const day = (d: string | null | undefined): string => (d ? String(d).slice(0, 10) : '');
export const longDay = (d: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-CA', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' }) : '');
/** Cents in any currency: 1234 CAD is "CA$12.34" in Canadian writing, always with the code. */
export const money = (cents: number, cur: string): string => `${cents < 0 ? '-' : ''}${(Math.abs(cents) / 100).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;
export const Ext = ({ href, children }: { href: string; children: string }) => <a href={href} rel="noopener noreferrer nofollow" target="_blank">{children}</a>;
