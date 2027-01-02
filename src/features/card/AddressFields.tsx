'use client';
import { useRef, useState } from 'react';
import { townsAction } from '@/server/actions/card';
import { NO_POSTAL, postalLook, postalProblem, regionOf, regionWord, type Towns } from './address-help';

/** Where the card goes. The country comes first: it brings the towns to choose from, the word for the region and the shape of the postal
 *  code. Typed letters stay on this page until the order is sent. */
export function AddressFields({ countries }: { countries: Array<[string, string]> }) {
  const [country, setCountry] = useState(''), [towns, setTowns] = useState<Towns | null>(null), [bad, setBad] = useState<string | null>(null);
  const now = useRef(''), other = (e: { currentTarget: HTMLInputElement | HTMLSelectElement }, name: string) => e.currentTarget.form?.elements.namedItem(name) as HTMLInputElement | null;
  const look = postalLook(country), none = NO_POSTAL.includes(country);
  const pick = (e: React.ChangeEvent<HTMLSelectElement>) => { const c = e.currentTarget.value; setCountry(c); now.current = c; setTowns(null); setBad(postalProblem(c, other(e, 'postal')?.value ?? '')); void townsAction(c).then((t) => { if (now.current === c) setTowns(t); }).catch(() => {}); };
  const city = (e: React.ChangeEvent<HTMLInputElement>) => { const r = regionOf(towns, e.currentTarget.value), at = other(e, 'region'); if (r && at && !at.value) at.value = r; };
  const field = (name: string, label: string, auto: string, req = true, max = 120, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => <div className="field"><label className="label" htmlFor={`a-${name}`}>{label}</label><input className="input" id={`a-${name}`} name={name} autoComplete={`shipping ${auto}`} required={req} maxLength={max} {...more} /></div>;
  return (<>
    <div className="field"><label className="label" htmlFor="a-country">Country</label><select className="input" id="a-country" name="country" autoComplete="shipping country" required value={country} onChange={pick}>
      <option value="" disabled>Choose</option>{countries.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></div>
    {field('name', 'Name on the parcel', 'name', true, 80)}
    {field('line1', 'Street address', 'address-line1')}
    {field('line2', 'Apartment, suite (optional)', 'address-line2', false)}
    {field('city', 'City', 'address-level2', true, 80, { list: 'a-cities', onChange: city })}
    {field('region', `${regionWord(country)} (optional)`, 'address-level1', false, 80, { list: 'a-regions' })}
    <div className="field"><label className="label" htmlFor="a-postal">{none ? 'Postal code (optional)' : 'Postal code'}</label><input className="input" id="a-postal" name="postal" autoComplete="shipping postal-code" autoCapitalize="characters" required={!none} maxLength={20} placeholder={look ?? undefined} aria-invalid={bad ? true : undefined} aria-describedby={bad ? 'a-postal-bad' : undefined} onInput={() => setBad(null)} onBlur={(e) => setBad(postalProblem(country, e.target.value))} />
      {bad && <p className="hint hint--bad" id="a-postal-bad" role="alert">{bad}</p>}</div>
    <datalist id="a-cities">{towns?.cities.map(([c, r]) => <option key={`${c}|${r}`} value={c}>{r}</option>)}</datalist>
    <datalist id="a-regions">{towns?.regions.map((r) => <option key={r} value={r} />)}</datalist>
  </>);
}
