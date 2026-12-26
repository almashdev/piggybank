import Link from 'next/link';
import QRCode from 'qrcode-generator';
import type { ReactNode } from 'react';
import { PigRelief } from '@/components/pig';
import { at, day, label, pts, usd } from './format';
import { PAY_WORD, cardWord } from './words';

export interface CardJson { id: string; kind: string; design: string; colour: string; nickname: string; last4: string | null; label: string; exp: string | null; status: string; frozen_by: string | null;
  per_tx_usd: number | null; daily_usd: number | null; monthly_usd: number | null; online: boolean; in_store: boolean; contactless: boolean; atm: boolean; foreign: boolean;
  blocked_mccs: number[]; blocked_merchants: string[]; blocked_cats: string[]; blocked_names: Array<{ id: string; name: string }>; lock_on: boolean; lock_merchant: string | null; lock_until: string | null; vault_number: number | null; spent_today: number; spent_month: number }
export interface TxJson { id: string; at: string; settled_at: string | null; kind: string; status: string; merchant: string; merchant_id: string | null; mcc: number | null; category: string; amount_cents: number;
  currency: string; refunded_cents: number; card: string | null; card_id: string | null; decline_code: string | null; merchant_blocked?: boolean; decline: { reason: string; fix: string; action: string } | null; points: number;
  dispute: { id: string; status: string } | null; dispute_until: string | null }

export function CardFace({ c }: { c: Pick<CardJson, 'design' | 'colour' | 'nickname' | 'last4' | 'exp' | 'status' | 'kind' | 'vault_number'> & Partial<Pick<CardJson, 'lock_on' | 'lock_merchant'>> }) {
  const tone = c.design === 'vault' ? 'vault' : c.colour === 'pink' && c.design === 'piglet' ? 'pink' : c.colour;
  return (
    <div className={`cardface cardface--${tone}${c.status === 'frozen' ? ' is-frozen' : ''}`} role="img" aria-label={`${c.nickname}, ${c.kind} card ending ${c.last4 ?? 'not made yet'}, ${cardWord(c.status)}`}>
      <PigRelief />
      <div className="cardface__meta"><strong>PiggyBank</strong><span>{c.vault_number ? `No. ${String(c.vault_number).padStart(3, '0')}` : label(c.kind)}</span></div>
      {c.lock_on && c.status !== 'frozen' && <span className="cardface__tag">{c.lock_merchant ? 'One shop' : 'Locks to first shop'}</span>}
      <span className="cardface__chip" aria-hidden="true" />
      <span className="cardface__num" translate="no">{`•••• ${c.last4 ?? '····'}`}</span>
      <div className="cardface__meta"><span>{c.nickname}</span><span>{c.status === 'pending_issue' ? cardWord(c.status) : c.exp ?? ''}</span></div>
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
  return <section className="section" id={id} ><h2>{title}</h2>{children}</section>;
}
/** Payments, one row each: the shop and the amount, then the day, the card and what happened. */
export function TxRows({ rows, link = true }: { rows: TxJson[]; link?: boolean }) {
  return (<ul className="tx">{rows.map((t) => { const inner = <>
    <strong>{t.merchant}</strong><Money cents={t.amount_cents} sign />
    <small>{at(t.at)}{t.card ? ` · ${t.card}` : ''}</small><small className={t.status === 'declined' ? 'is-bad' : undefined}>{t.kind === 'refund' ? 'Refund' : t.status === 'settled' && t.points ? `+${pts(t.points)} pts` : PAY_WORD[t.status] ?? PAY_WORD.settled}</small>
    {t.decline && <small className="tx__why">{t.decline.reason}</small>}</>;
    return <li key={t.id}>{link ? <Link className={t.status === 'declined' ? 'tx__row is-off' : 'tx__row'} href={`/account/transactions/${t.id}`}>{inner}</Link> : <div className={t.status === 'declined' ? 'tx__row is-off' : 'tx__row'}>{inner}</div>}</li>; })}</ul>);
}
/** The PIN field, the same everywhere. It is never sent to a chat or an email. */
export function PinField({ id, label: l = 'Your 6-digit PIN', required = true }: { id: string; label?: string; required?: boolean }) {
  return <div className="field"><label className="label" htmlFor={id}>{l}</label><input className="input" id={id} name="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" required={required} /></div>;
}
/** The hidden fields of a card action (cardAct): the operation, the page to refresh, and its values. */
export function Op({ op, path, set = {} }: { op: string; path: string; set?: Record<string, string | number | boolean> }) {
  return <><input type="hidden" name="_op" value={op} /><input type="hidden" name="_path" value={path} />{Object.entries(set).map(([k, v]) => <input key={k} type="hidden" name={typeof v === 'number' ? `n:${k}` : typeof v === 'boolean' ? `b:${k}` : k} value={String(v)} />)}</>;
}
/** A second step: the button opens a plain summary, and the summary holds the button that does it. */
export function Ask({ label: l, primary, children }: { label: string; primary?: boolean; children: ReactNode }) {
  return <details className="ask"><summary className={`btn${primary ? ' btn--primary' : ''}`}>{l}</summary><div className="ask__box">{children}</div></details>;
}
export function Fold({ title, note, open, children }: { title: string; note?: string; open?: boolean; children: ReactNode }) {
  return <details className="fold" open={open}><summary><span>{title}{note && <small> {note}</small>}</span></summary>{children}</details>;
}
/** A setting as a switch inside a form: off is sent too. */
export function SwitchRow({ name, title, note, on }: { name: string; title: string; note?: string; on: boolean }) {
  return <label className="switch-row"><span><strong>{title}</strong>{note && <small>{note}</small>}</span><input type="hidden" name={`b:${name}`} value="false" /><input type="checkbox" role="switch" className="switch" name={`b:${name}`} defaultChecked={on} /></label>;
}
export function Qr({ text }: { text: string }) {
  const q = QRCode(0, 'M'); q.addData(text); q.make();
  // the SVG is made here from the address, never from what a visitor typed
  return <div role="img" aria-label="QR code of the deposit address" style={{ maxWidth: 220, background: 'white', padding: 8, borderRadius: 12 }} dangerouslySetInnerHTML={{ __html: q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) }} />;
}
export const Footer = () => <p className="hint" style={{ marginTop: 48 }}>PiggyBank will never ask for your PIN, CVV or Telegram code. Support never messages you first. Times are Toronto time. <Link className="whole" href="/status">Service status</Link> · <Link href="/transparency">Transparency</Link></p>;
export { day, at };
