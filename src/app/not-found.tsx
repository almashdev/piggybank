import Link from 'next/link';

export const metadata = { title: 'Page not found', robots: { index: false, follow: false } };
export default function NotFound() {
  return (
    <main className="auth stack"><p className="kicker">404</p><h1>That page is not here</h1>
      <p className="muted">The address may be old or mistyped.</p>
      <div className="row"><Link className="btn btn--primary" href="/">Go to the home page</Link><Link className="btn" href="/contact">Contact us</Link></div></main>
  );
}
