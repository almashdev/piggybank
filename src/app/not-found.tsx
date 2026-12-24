import Link from 'next/link';

export const metadata = { title: 'Page not found', robots: { index: false, follow: false } };
/** A missing record inside a portal. The public site has its own page with the header, footer and search: (site)/not-found.tsx. */
export default function NotFound() {
  return (
    <main className="auth stack"><h1 style={{ fontSize: 'var(--fs-d2)' }}>That page is not here</h1>
      <p className="muted">It may have been removed, or the address is mistyped.</p>
      <div className="row"><Link className="btn btn--primary" href="/">Go to the home page</Link><Link className="btn" href="/contact">Contact us</Link></div></main>
  );
}
