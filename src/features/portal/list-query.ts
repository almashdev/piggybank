// The address of a list is its state: search, filters, sort and page all live in it, so a view can be linked, saved and
// exported. Pure (no React, no imports): unit tested, shared by the page and the CSV route.
export type Params = Record<string, string | string[] | undefined>;
export const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] ?? '' : v ?? '');
export interface ListCol<T> { label: string; /** plain text for search, sort and CSV */ text?: (r: T) => string | number | null | undefined; sort?: string }
export interface ListFilter<T> { name: string; label: string; options: Array<[string, string]>; test: (r: T, v: string) => boolean }
export interface ListRules<T> { cols: Array<ListCol<T>>; filters?: Array<ListFilter<T>> }
export const PAGE = 50;
const val = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : v);

/** Search, filter and sort. An empty value sorts last whichever way the list runs. */
export function applyList<T>(rows: T[], rules: ListRules<T>, sp: Params): T[] {
  const q = one(sp.q).trim().toLowerCase();
  let out = rows;
  if (q) out = out.filter((r) => rules.cols.some((c) => c.text && String(val(c.text(r))).toLowerCase().includes(q)));
  for (const f of rules.filters ?? []) { const v = one(sp[f.name]); if (v && f.options.some(([k]) => k === v)) out = out.filter((r) => f.test(r, v)); }
  const sort = one(sp.sort), down = sort.startsWith('-'), col = rules.cols.find((c) => c.sort && c.sort === sort.replace(/^-/, ''));
  if (col?.text) out = [...out].sort((a, b) => {
    const x = val(col.text!(a)), y = val(col.text!(b));
    if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1;
    const n = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en');
    return down ? -n : n;
  });
  return out;
}
export function pageOf<T>(rows: T[], sp: Params): { rows: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), page = Math.min(pages, Math.max(1, Math.trunc(Number(one(sp.page))) || 1));
  return { rows: rows.slice((page - 1) * PAGE, page * PAGE), page, pages };
}
/** The address with some parts changed; an empty value leaves the address. Changing anything but the page goes back to page 1. */
export function listHref(base: string, sp: Params, change: Record<string, string>, keep: string[]): string {
  const u = new URLSearchParams();
  for (const k of keep) { const v = one(sp[k]); if (v) u.set(k, v); }
  if (!('page' in change)) u.delete('page');
  for (const [k, v] of Object.entries(change)) if (v) u.set(k, v); else u.delete(k);
  const s = u.toString();
  return s ? `${base}?${s}` : base;
}
/** A CSV cell: quoted, and a leading = + - @ is neutralised so a spreadsheet never runs it as a formula (a plain number stays a number). */
export const cell = (v: unknown): string => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
export const toCsv = <T,>(rows: T[], cols: Array<ListCol<T>>): string => [cols.filter((c) => c.text).map((c) => cell(c.label)), ...rows.map((r) => cols.filter((c) => c.text).map((c) => cell(c.text!(r))))].map((l) => l.join(',')).join('\r\n') + '\r\n';
