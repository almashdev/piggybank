// Sales of a partner business from its own paid invoices, by month in Toronto time and by token. No imports: unit tested.
export interface Inv { issued_at: string; total: string; token: string }
export function salesByMonth(inv: Inv[], months = 6): Array<{ month: string; label: string; orders: number; totals: string }> {
  const by = new Map<string, { orders: number; t: Map<string, number> }>();
  for (const i of inv) {
    const k = new Date(i.issued_at).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }).slice(0, 7), m = by.get(k) ?? { orders: 0, t: new Map() };
    m.orders++; m.t.set(i.token, (m.t.get(i.token) ?? 0) + Number(i.total)); by.set(k, m);
  }
  return [...by].sort((a, b) => b[0].localeCompare(a[0])).slice(0, months).map(([month, m]) => ({ month, label: new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }), orders: m.orders,
    totals: [...m.t].map(([t, v]) => `${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${t}`).join(', ') }));
}
