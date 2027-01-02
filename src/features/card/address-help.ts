// Address help that needs no outside service: how each country writes its postal code, and the towns and regions our own server knows.
// What a person types is matched on their own screen; only the country they chose is asked for. The website and the app keep the same file.
/** The towns of a country with their region, the largest first, and its regions. */
export interface Towns { regions: string[]; cities: Array<[string, string]> }
/** Written the way the country writes it, so a card is never made and paid for with an address nothing can reach (REQ-084). */
const FIVE: [RegExp, string] = [/^\d{5}$/, '12345'], FOUR: [RegExp, string] = [/^\d{4}$/, '1234'];
const POSTAL: Record<string, [RegExp, string]> = { CA: [/^[A-Z]\d[A-Z] ?\d[A-Z]\d$/, 'A1A 1A1'], US: [/^\d{5}(-?\d{4})?$/, '12345'], GB: [/^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/, 'AB1 2CD'], IE: [/^[A-Z]\d[\dW] ?[A-Z\d]{4}$/, 'A12 B345'], AU: FOUR, NZ: FOUR, DE: FIVE, FR: FIVE, ES: FIVE, IT: FIVE, MX: FIVE,
  NL: [/^\d{4} ?[A-Z]{2}$/, '1234 AB'], PT: [/^\d{4}-?\d{3}$/, '1234-567'], JP: [/^\d{3}-?\d{4}$/, '123-4567'], BR: [/^\d{5}-?\d{3}$/, '12345-678'], SG: [/^\d{6}$/, '123456'] };
/** Places with no postal codes: the box may stay empty. */
export const NO_POSTAL: readonly string[] = ['AE', 'HK'];
/** What a postal code looks like there, or null when we hold no rule for it. */
export const postalLook = (country: string): string | null => POSTAL[country]?.[1] ?? null;
/** What is wrong with this postal code in this country, in plain words, or null. */
export function postalProblem(country: string, postal: string): string | null {
  const p = POSTAL[country], v = postal.replace(/\s+/g, ' ').trim().toUpperCase();
  return p && v && !p[0].test(v) ? `Check the postal code: it looks like ${p[1]} there.` : null;
}
/** The word a country uses for its regions. */
export const regionWord = (country: string): string => (['US', 'AU', 'MX', 'BR'].includes(country) ? 'State' : country === 'CA' ? 'Province' : country === 'JP' ? 'Prefecture' : country === 'AE' ? 'Emirate' : 'State or province');
/** Without accents or capitals, so "montreal" finds Montréal. */
const flat = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u2019/g, "'").trim().toLowerCase();
/** Up to `n` towns that start with what was typed. None once it is written in full, or for one letter. */
export function townsLike(t: Towns | null, typed: string, n = 5): Array<[string, string]> {
  const q = flat(typed);
  if (!t || q.length < 2) return [];
  const hit = t.cities.filter(([c]) => flat(c).startsWith(q));
  return hit.some(([c]) => c === typed.trim()) ? [] : hit.slice(0, n);
}
/** The region of a town when only one town of that name is known there. */
export function regionOf(t: Towns | null, city: string): string | null {
  const q = flat(city), hit = t && q ? t.cities.filter(([c]) => flat(c) === q) : [];
  return hit.length === 1 && hit[0]![1] ? hit[0]![1] : null;
}
