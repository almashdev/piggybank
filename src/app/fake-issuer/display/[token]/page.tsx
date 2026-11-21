import { notFound } from 'next/navigation';
import { fakeDisplay } from '@/server/card';

// The fake issuer's own hosted card view (what the real issuer's secure iframe is). It exists only with the fake
// issuer, shows a test number once, and is never indexed. With a real issuer this page is not used.
export const metadata = { title: 'Test card details', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const sim = await fakeDisplay();
  const { token } = await params;
  if (!sim || !/^[0-9a-f]{36}$/.test(token)) notFound();
  const d = sim.takeDisplay(token);
  if (!d) return <main className="auth"><h1>This view has closed</h1><p>Open the card details again.</p></main>;
  return (<main className="auth stack" translate="no">
    <h1>Test card</h1><p className="hint">Test issuer: this number works only in tests.</p>
    <p className="cardface__num" style={{ fontSize: '1.4rem' }}>{d.pan.replace(/(\d{4})(?=\d)/g, '$1 ')}</p>
    <p>Expires {d.exp} · Code {d.cvv}</p>
  </main>);
}
