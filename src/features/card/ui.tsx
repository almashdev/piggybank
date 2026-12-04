import Link from 'next/link';
import QRCode from 'qrcode-generator';
import type { ReactNode } from 'react';
import { at, day, label, pts, usd } from './format';

export interface CardJson { id: string; kind: string; design: string; colour: string; nickname: string; last4: string | null; label: string; exp: string | null; status: string; frozen_by: string | null;
  per_tx_usd: number | null; daily_usd: number | null; monthly_usd: number | null; online: boolean; in_store: boolean; contactless: boolean; atm: boolean; foreign: boolean;
  blocked_mccs: number[]; blocked_merchants: string[]; vault_number: number | null; spent_today: number; spent_month: number }
export interface TxJson { id: string; at: string; settled_at: string | null; kind: string; status: string; merchant: string; merchant_id: string | null; mcc: number | null; category: string; amount_cents: number;
  currency: string; refunded_cents: number; card: string | null; card_id: string | null; decline_code: string | null; decline: { reason: string; fix: string; action: string } | null; points: number;
  dispute: { id: string; status: string } | null; dispute_until: string | null }

const NAV: Array<[string, string]> = [['/account', 'Home'], ['/account/cards', 'Cards'], ['/account/topup', 'Top up'], ['/account/transactions', 'Payments'], ['/account/rewards', 'Rewards'],
  ['/account/tier', 'Tier'], ['/account/referral', 'Refer'], ['/account/cases', 'Help and cases'], ['/account/security', 'Security'], ['/account/settings', 'Settings']];
/** The cardholder's sections; at phone width it scrolls sideways with a faded edge. */
export function CardNav({ here }: { here: string }) {
  return <nav className="subnav" aria-label="Your account">{NAV.map(([h, n]) => <Link key={h} href={h} aria-current={h === here ? 'page' : undefined}>{n}</Link>)}</nav>;
}
export function CardFace({ c }: { c: Pick<CardJson, 'design' | 'colour' | 'nickname' | 'last4' | 'exp' | 'status' | 'kind' | 'vault_number'> }) {
  const tone = c.design === 'vault' ? 'vault' : c.colour === 'pink' && c.design === 'piglet' ? 'pink' : c.colour;
  return (
    <div className={`cardface cardface--${tone}${c.status === 'frozen' ? ' is-frozen' : ''}`} role="img" aria-label={`${c.nickname}, ${c.kind} card ending ${c.last4 ?? 'pending'}, ${c.status}`}>
      <div className="cardface__meta"><strong>PiggyBank</strong><span>{c.vault_number ? `No. ${String(c.vault_number).padStart(3, '0')}` : label(c.kind)}</span></div>
      <span className="cardface__chip" aria-hidden="true" />
      <span className="cardface__num" translate="no">{`•••• ${c.last4 ?? '····'}`}</span>
      <div className="cardface__meta"><span>{c.nickname}</span><span>{c.status === 'pending_issue' ? 'Being made' : c.exp ?? ''}</span></div>
    </div>);
}
export function Money({ cents, big, sign }: { cents: number; big?: boolean; sign?: boolean }) {
  return <span className={`money${big ? ' money--big' : ''}${sign && cents > 0 ? ' money--in' : ''}`}>{`${sign && cents > 0 ? '+' : ''}${usd(cents)}`}</span>;
}
export function Progress({ value, max, text }: { value: number; max: number; text: string }) {
  const p = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 100;
  return <div><div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p} aria-label={text}><span style={{ width: `${p}%` }} /></div><p className="hint">{text}</p></div>;
}
export function Empty({ text, href, cta }: { text: string; href?: string; cta?: string }) {
  return <div className="card empty"><p>{text}</p>{href && cta && <p><Link className="btn btn--primary btn--sm" href={href}>{cta}</Link></p>}</div>;
}
export function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return <section className="section" id={id} style={{ marginTop: 32 }}><h2>{title}</h2>{children}</section>;
}
export function TxRows({ rows, link = true }: { rows: TxJson[]; link?: boolean }) {
  return (
    <div className="scroll"><table className="tbl"><thead><tr><th scope="col">When</th><th scope="col">Where</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col">Points</th></tr></thead>
      <tbody>{rows.map((t) => <tr key={t.id}>
        <td>{at(t.at)}</td>
        <td>{link ? <Link href={`/account/transactions/${t.id}`}>{t.merchant}</Link> : t.merchant}<small className="hint"> {t.category}{t.card ? ` · ${t.card}` : ''}</small></td>
        <td className="num"><Money cents={t.amount_cents} sign /></td>
        <td>{t.status === 'declined' ? <span className="badge badge--failed">Declined</span> : t.status === 'pending' ? <span className="badge">Pending</span> : <span className={`badge badge--${t.status === 'settled' ? 'active' : 'closed'}`}>{label(t.status)}</span>}
          {t.decline && <small className="hint"> {t.decline.reason}</small>}</td>
        <td className="num">{t.points ? pts(t.points) : ''}</td></tr>)}</tbody></table></div>);
}
export function Qr({ text }: { text: string }) {
  const q = QRCode(0, 'M'); q.addData(text); q.make();
  // the SVG is made here from the address, never from what a visitor typed
  return <div role="img" aria-label="QR code of the deposit address" style={{ maxWidth: 220, background: 'white', padding: 8, borderRadius: 12 }} dangerouslySetInnerHTML={{ __html: q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) }} />;
}
export const Footer = () => <p className="hint" style={{ marginTop: 40 }}>PiggyBank will never ask for your PIN, CVV or Telegram code. Support never messages you first. <Link href="/status">Service status</Link> · <Link href="/transparency">Transparency</Link></p>;
export { day, at };
