import Link from 'next/link';
import type { Para } from './page-text';

/** A paragraph of the shared page text, its links as site links. */
export function ParaText({ p }: { p: Para }) {
  return <>{p.map((x, i) => (typeof x === 'string' ? x : <Link key={i} href={x.href}>{x.label}</Link>))}</>;
}
