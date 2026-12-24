// One setting as the page shows it. The limits are read when the database gives them (min, max, choices, format, second
// Admin): a setting without them shows none. No imports: unit tested.
export interface Setting { key: string; value: unknown; label: string; grp: string; kind: string; updated_at: string; min?: number | string | null; max?: number | string | null; choices?: unknown; format?: string | null; hint?: string | null; two_person?: boolean | null; pending?: unknown }
export const shown = (r: Setting): string => (r.kind === 'switch' ? String(r.value === true) : r.kind === 'list' ? JSON.stringify(r.value ?? []) : r.value === null || r.value === undefined ? '' : String(r.value).replace(/\r\n/g, '\n'));
export const choicesOf = (r: Setting): Array<[string, string]> => (Array.isArray(r.choices) ? r.choices : []).map((c) => { const v = Array.isArray(c) ? String(c[0]) : typeof c === 'object' && c ? String((c as { value?: unknown }).value ?? '') : String(c); const l = Array.isArray(c) ? String(c[1] ?? c[0]) : typeof c === 'object' && c ? String((c as { label?: unknown }).label ?? v) : v; return [v, l.charAt(0).toUpperCase() + l.slice(1).replace(/_/g, ' ')] as [string, string]; }).filter(([v]) => v !== '');
export function limitText(r: Setting): string {
  const n = (v: unknown) => v !== null && v !== undefined && v !== '', parts = [
    n(r.min) && n(r.max) ? `From ${r.min} to ${r.max}` : n(r.min) ? `At least ${r.min}` : n(r.max) ? `At most ${r.max}` : '', r.hint ?? '', !r.hint && r.format ? `Format: ${r.format}` : '', r.two_person ? 'A second Admin approves a change' : ''].filter(Boolean);
  return parts.length ? `${parts.join('. ').replace(/\.\./g, '.').replace(/\.$/, '')}.` : '';
}
export const title = (g: string) => (g.length <= 3 ? g.toUpperCase() : g.charAt(0).toUpperCase() + g.slice(1).replace(/_/g, ' '));
