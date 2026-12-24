import Link from 'next/link';
import type { ReactNode } from 'react';
import { read } from '@/lib/server/session';
import { settle } from '@/lib/settle';
import { Do } from './ui';
import { BulkBar, type BulkChoice } from './bulk';
import { applyList, listHref, one, pageOf, type ListCol, type ListRules, type Params } from './list-query';

export interface DataCol<T> extends ListCol<T> { cell?: (r: T) => ReactNode }
export interface DataListDef<T> extends ListRules<T> { list: string; cols: Array<DataCol<T>>; rowKey: (r: T) => string; /** the most rows the read gives back */ cap?: number }

/** The one list of the portals: search, filters, sort and page live in the address; a view can be saved per person; ticked
 *  rows get one action; an Admin takes the CSV. On a phone each row is a card. `tab` names the address parts the page itself uses. */
export async function DataList<T>({ def, rows, base, sp, tab = [], empty, bulk, item, exportable }: { def: DataListDef<T>; rows: T[]; base: string; sp: Params; tab?: string[]; empty: string; bulk?: BulkChoice[]; /** what the bulk action gets for one row (default its key) */ item?: (r: T) => string; exportable?: boolean }) {
  const names = [...tab, 'q', 'sort', 'page', ...(def.filters ?? []).map((f) => f.name)];
  const found = applyList(rows, def, sp), p = pageOf(found, sp), id = `bulk-${def.list}`;
  const views = await settle(read<Array<{ id: string; name: string; query: string }>>('staff', 'views', { list: def.list }), [], 'saved views');
  const now = listHref('', sp, { page: '' }, names).replace(/^\?/, ''), sort = one(sp.sort), sorts = def.cols.filter((c) => c.sort);
  const narrowed = Boolean(one(sp.q) || (def.filters ?? []).some((f) => one(sp[f.name])));
  return (<section aria-label="List" className="dl">
    <form action={base} method="get" role="search" className="dl__bar">
      {tab.map((t) => (one(sp[t]) ? <input key={t} type="hidden" name={t} value={one(sp[t])} /> : null))}
      <label className="dl__q"><span className="label">Search this list</span><input className="input" type="search" name="q" defaultValue={one(sp.q)} maxLength={80} /></label>
      {((def.filters ?? []).length > 0 || sorts.length > 0) && <details className="dl__more" open={Boolean(narrowed || sort)}><summary>Filter and sort</summary><div className="dl__filters">
      {(def.filters ?? []).map((f) => <label key={f.name}><span className="label">{f.label}</span><select className="input" name={f.name} defaultValue={one(sp[f.name])}><option value="">Any</option>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>)}
      {sorts.length > 0 && <label><span className="label">Sort</span><select className="input" name="sort" defaultValue={sort}><option value="">As listed</option>{sorts.flatMap((c) => [<option key={c.sort} value={c.sort}>{c.label}, up</option>, <option key={`-${c.sort}`} value={`-${c.sort}`}>{c.label}, down</option>])}</select></label>}
      </div></details>}
      <button className="btn btn--sm" type="submit">Show</button>
      {(narrowed || sort) && <Link className="btn btn--sm" href={listHref(base, sp, { q: '', sort: '', page: '', ...Object.fromEntries((def.filters ?? []).map((f) => [f.name, ''])) }, names)}>Clear</Link>}
    </form>
    <div className="dl__views">
      {views.map((v) => <span key={v.id} className="chip"><Link href={`${base}?${v.query}`} aria-current={v.query === now ? 'page' : undefined}>{v.name}</Link><Do name="view_save" path={base} set={{ id: v.id }} submit={`Remove ${v.name}`} done="View removed." /></span>)}
      {now && !views.some((v) => v.query === now) && <details className="confirm"><summary className="btn btn--sm">Save this view</summary><div className="confirm__box"><Do name="view_save" path={base} set={{ list: def.list, query: now }} submit="Save view" done="View saved." inline={false}><label className="label" htmlFor={`v-${def.list}`}>Name</label><input className="input" id={`v-${def.list}`} name="name" required maxLength={40} /></Do></div></details>}
      <span className="hint">{found.length === rows.length ? `${rows.length} in this list` : `${found.length} of ${rows.length}`}{def.cap && rows.length >= def.cap ? `. Only the newest ${def.cap.toLocaleString('en-US')} are loaded` : ''}</span>
      {exportable && found.length > 0 && <a className="btn btn--sm" href={`/staff/export/${def.list}${now ? `?${now}` : ''}`} download>Export CSV</a>}
    </div>
    {bulk && p.rows.length > 0 && <BulkBar id={id} path={base} choices={bulk} />}
    {!p.rows.length ? <p className="empty">{narrowed ? 'Nothing matches. Clear the filters to see the whole list.' : empty}</p>
      : <div className="scroll scroll--rows" tabIndex={0} role="group" aria-label={`Table: ${def.cols.map((c) => c.label).filter(Boolean).join(', ')}`}><table className="tbl"><thead><tr>{bulk && <th scope="col"><span className="sr">Choose</span></th>}
        {def.cols.map((c) => <th key={c.label} scope="col" aria-sort={c.sort && sort.replace(/^-/, '') === c.sort ? (sort.startsWith('-') ? 'descending' : 'ascending') : undefined}>{c.sort ? <Link href={listHref(base, sp, { sort: sort === c.sort ? `-${c.sort}` : c.sort }, names)}>{c.label}{sort === c.sort ? ' ↑' : sort === `-${c.sort}` ? ' ↓' : ''}</Link> : c.label}</th>)}</tr></thead>
        <tbody>{p.rows.map((r) => <tr key={def.rowKey(r)} data-row>{bulk && <td className="pick"><label><span className="sr">Choose this row</span><input type="checkbox" name="row" form={id} value={item ? item(r) : def.rowKey(r)} autoComplete="off" /></label></td>}
          {def.cols.map((c) => <td key={c.label} data-label={c.label}><div className="cell">{c.text?.(r) === '' && !c.sort ? null : c.cell ? c.cell(r) : c.text?.(r) ?? null}</div></td>)}</tr>)}</tbody></table></div>}
    {p.pages > 1 && <nav className="pager" aria-label="Pages">{p.page > 1 && <Link className="btn btn--sm" href={listHref(base, sp, { page: String(p.page - 1) }, names)}>Previous page</Link>}<span className="hint">Page {p.page} of {p.pages}</span>{p.page < p.pages && <Link className="btn btn--sm" href={listHref(base, sp, { page: String(p.page + 1) }, names)}>Next page</Link>}</nav>}
  </section>);
}
