import type { PDFFont } from 'pdf-lib';
import { routeName } from '../card/format.ts';

// The papers an Admin sends: an invoice to anyone and a partner's payout statement, as a PDF in this brand (REQ-003, 0149). The figures come from
// the database as they are; nothing is worked out again here. Letter, upright, more pages when the lines need them.
export interface InvoiceDoc { number: string | null; status: string; buyer_name: string; buyer_address: string | null; buyer_tax_no: string | null; lines: Array<{ text: string; qty: number | string; unit_cents: number; cents: number }>; currency: string; subtotal_cents: number;
  tax_label: string | null; tax_rate: number | string | null; tax_included: boolean; tax_cents: number; total_cents: number; paid_cents: number; due_on: string; issued_on: string | null; paid_on: string | null; note: string | null; pay_note: string | null;
  token: string | null; network: string | null; pay_amount: number | string | null; seller_name: string; seller_address: string | null; seller_tax_no: string | null }
export interface PayoutDoc { no: number; partner: string; code: string; token: string; up_to: string; paid_on: string | null; ref: string | null; seller: string; seller_address: string | null; cents: number; lines: Array<{ on: string; base: number | string; rate_pct: number | string; amount: number | string }> }
type Cell = [text: string, x: number, right?: boolean];

export const sum = (cents: number, cur: string): string => `${(cents / 100).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;
export const dayWords = (d: string | null): string => (d ? new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-CA', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' }) : '');
export const statementNo = (n: number): string => `PS-${String(n).padStart(6, '0')}`;
export const taxWords = (i: InvoiceDoc): string => `${i.tax_label} ${Number(i.tax_rate)}%${i.tax_included ? ', included' : ''}`;

async function sheet(title: string) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle(title); doc.setAuthor('PiggyBank');
  const W = 612, H = 792, M = 54, ink = rgb(0.06, 0.06, 0.08), soft = rgb(0.38, 0.37, 0.43), pink = rgb(0.847, 0.106, 0.471), line = rgb(0.85, 0.84, 0.88);
  const known = new Set(font.getCharacterSet());
  // the font holds western letters: another one is written without its accent, or as a question mark
  const clean = (s: string) => [...s.replace(/\s+/g, ' ')].map((c) => (known.has(c.codePointAt(0)!) ? c : [...c.normalize('NFKD')].filter((x) => known.has(x.codePointAt(0)!)).join('') || '?')).join('');
  let page = doc.addPage([W, H]), y = H - M;
  const room = (h: number) => { if (y - h < M) { page = doc.addPage([W, H]); y = H - M; } };
  const wrap = (s: string, w: number, size: number, f: PDFFont = font): string[] => {
    const out: string[] = [];
    for (const part of s.split('\n')) {
      let cur = '';
      for (let word of clean(part).split(' ')) {
        while (f.widthOfTextAtSize(word, size) > w) { let n = word.length; while (n > 1 && f.widthOfTextAtSize(word.slice(0, n), size) > w) n--; if (cur) { out.push(cur); cur = ''; } out.push(word.slice(0, n)); word = word.slice(n); }
        const next = cur ? `${cur} ${word}` : word;
        if (f.widthOfTextAtSize(next, size) > w) { out.push(cur); cur = word; } else cur = next;
      }
      out.push(cur);
    }
    return out;
  };
  const put = (s: string, x: number, o: { size?: number; f?: PDFFont; color?: typeof ink; right?: boolean } = {}) => { const t = clean(s), f = o.f ?? font, size = o.size ?? 10; page.drawText(t, { x: o.right ? x - f.widthOfTextAtSize(t, size) : x, y, size, font: f, color: o.color ?? ink }); };
  const para = (s: string, o: { size?: number; f?: PDFFont; color?: typeof ink; w?: number; x?: number } = {}) => { const size = o.size ?? 10; for (const l of wrap(s, o.w ?? W - 2 * M, size, o.f)) { room(size + 5); put(l, o.x ?? M, o); y -= size + 5; } };
  const rule = () => { page.drawLine({ start: { x: M, y: y + 4 }, end: { x: W - M, y: y + 4 }, thickness: 0.8, color: line }); y -= 12; };
  const row = (cells: Cell[], o: { f?: PDFFont; color?: typeof ink; size?: number } = {}) => { room(18); for (const [s, x, right] of cells) put(s, x, { ...o, right }); y -= 16; };
  put('Piggy', M, { size: 18, f: bold }); put('Bank', M + bold.widthOfTextAtSize('Piggy', 18), { size: 18, f: bold, color: pink });
  return { doc, bold, soft, W, M, put, para, rule, row, room, wrap, down: (n: number) => { y -= n; }, at: () => y, to: (v: number) => { y = v; } };
}

export async function invoicePdf(i: InvoiceDoc): Promise<Uint8Array> {
  const name = i.number ? `Invoice ${i.number}` : 'Draft invoice', p = await sheet(name), R = p.W - p.M, right = p.W / 2 + 12, half = p.W / 2 - p.M - 12;
  p.put(name, R, { size: 16, f: p.bold, right: true }); p.down(40);
  // who it is from and who it is for, side by side
  const top = p.at();
  p.para('From', { color: p.soft, size: 9 }); p.para(i.seller_name, { f: p.bold, w: half }); if (i.seller_address) p.para(i.seller_address, { w: half }); if (i.seller_tax_no) p.para(`Tax number ${i.seller_tax_no}`, { w: half });
  const left = p.at(); p.to(top);
  p.para('To', { color: p.soft, size: 9, x: right }); p.para(i.buyer_name, { f: p.bold, x: right, w: half }); if (i.buyer_address) p.para(i.buyer_address, { x: right, w: half }); if (i.buyer_tax_no) p.para(`Tax number ${i.buyer_tax_no}`, { x: right, w: half });
  p.to(Math.min(left, p.at()) - 12);
  p.row([['Date', p.M], ['Due', p.M + 150], ['Status', p.M + 300]], { color: p.soft, size: 9 });
  const state: Record<string, string> = { draft: 'Draft, not sent', due: 'To be paid', overdue: 'Overdue', paid: `Paid ${dayWords(i.paid_on)}`, void: 'Cancelled' };
  p.row([[i.issued_on ? dayWords(i.issued_on) : 'The day it is sent', p.M], [dayWords(i.due_on), p.M + 150], [state[i.status] ?? i.status, p.M + 300]], { f: p.bold }); p.down(14);
  const cols = [p.M, R - 190, R - 90, R] as const;
  p.row([['What it is for', cols[0]], ['How many', cols[1], true], ['Price', cols[2], true], ['Amount', cols[3], true]], { color: p.soft, size: 9 }); p.rule();
  for (const l of i.lines) {
    const text = p.wrap(l.text, cols[1] - p.M - 70, 10);
    p.room(16 * Math.min(text.length, 3));
    text.forEach((t, n) => p.row(n ? [[t, cols[0]]] : [[t, cols[0]], [String(Number(l.qty)), cols[1], true], [sum(l.unit_cents, '').trim(), cols[2], true], [sum(l.cents, '').trim(), cols[3], true]]));
    p.down(2);
  }
  p.room(110); p.rule();
  if (i.tax_label) {
    if (!i.tax_included) p.row([['Before tax', cols[2] - 20, true], [sum(i.subtotal_cents, '').trim(), R, true]]);
    p.row([[taxWords(i), cols[2] - 20, true], [sum(i.tax_cents, '').trim(), R, true]]);
  }
  p.row([['Total', cols[2] - 20, true], [sum(i.total_cents, i.currency), R, true]], { f: p.bold, size: 12 });
  if (i.paid_cents > 0 && i.status !== 'paid') { p.row([['Paid so far', cols[2] - 20, true], [sum(i.paid_cents, i.currency), R, true]]); p.row([['Still due', cols[2] - 20, true], [sum(i.total_cents - i.paid_cents, i.currency), R, true]], { f: p.bold }); }
  p.down(14);
  if (i.status === 'draft' || i.status === 'due' || i.status === 'overdue') {
    if (i.token && i.paid_cents === 0) { p.para('How to pay', { f: p.bold }); p.para(`${i.pay_amount ? `Send exactly ${Number(i.pay_amount)}` : 'Send'} ${routeName(i.token, i.network ?? '')}. The receiving address is on the invoice's page at piggybank.cards, which the email opens. We never send an address by email or in a file, so a forged one cannot redirect your payment.`); p.down(6); }
    if (i.pay_note) { if (!i.token || i.paid_cents > 0) p.para('How to pay', { f: p.bold }); p.para(i.pay_note); p.down(6); }
  }
  if (i.note) { p.para('Note', { f: p.bold }); p.para(i.note); }
  return p.doc.save();
}

export async function payoutPdf(s: PayoutDoc): Promise<Uint8Array> {
  const no = statementNo(s.no), p = await sheet(`Payout statement ${no}`), R = p.W - p.M, cols = [p.M + 240, p.M + 340, R] as const;
  p.put(`Payout statement ${no}`, R, { size: 16, f: p.bold, right: true }); p.down(40);
  p.para(`From ${s.seller}${s.seller_address ? `, ${s.seller_address.replace(/\s*\n\s*/g, ', ')}` : ''}`, { color: p.soft }); p.para(`For ${s.partner}, link code ${s.code}`, { f: p.bold, size: 12 });
  p.para(`Referral commissions earned up to ${dayWords(s.up_to)}.`); p.down(12);
  p.row([['Day of the order', p.M], ['Order value', cols[0], true], ['Rate', cols[1], true], ['Commission', cols[2], true]], { color: p.soft, size: 9 }); p.rule();
  const n = (v: number | string) => Number(v).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
  for (const l of s.lines) p.row([[dayWords(l.on), p.M], [`${n(l.base)} ${s.token}`, cols[0], true], [`${Number(l.rate_pct)}%`, cols[1], true], [`${n(l.amount)} ${s.token}`, cols[2], true]]);
  p.room(70); p.rule();
  p.row([['Total, rounded to the cent', cols[1], true], [sum(s.cents, s.token), R, true]], { f: p.bold, size: 12 }); p.down(10);
  p.para(s.paid_on ? `Paid on ${dayWords(s.paid_on)}. Reference of the transfer: ${s.ref}` : 'Not paid yet.');
  return p.doc.save();
}
