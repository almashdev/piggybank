import { BRAND, type BrandFacts } from './brand.ts';

export const esc = (s: unknown): string => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export interface Block { p?: string; h?: string; button?: { label: string; href: string }; code?: string; list?: string[] }
export interface Mail { subject: string; preheader: string; blocks: Block[]; category: 'transactional' | 'marketing' | 'staff'; unsubscribeUrl?: string }
export interface Rendered { subject: string; html: string; text: string }

const button = (b: { label: string; href: string }) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0"><tr><td style="background:${BRAND.pink};border-radius:999px"><a href="${esc(b.href)}" style="display:inline-block;padding:14px 28px;color:${BRAND.ink};font-weight:700;text-decoration:none;font-family:${BRAND.font}">${esc(b.label)}</a></td></tr></table>`;

/** One layout for every email: dark card, pink mark, coin-yellow rule, footer with the legal line and unsubscribe. */
export function render(m: Mail, f: BrandFacts = {}): Rendered {
  const body = m.blocks.map((b) => {
    if (b.h) return `<h1 style="margin:0 0 16px;font:700 24px/1.25 ${BRAND.font};color:${BRAND.text}">${esc(b.h)}</h1>`;
    if (b.p) return `<p style="margin:0 0 16px;font:400 16px/1.6 ${BRAND.font};color:${BRAND.soft}">${esc(b.p)}</p>`;
    if (b.button) return button(b.button);
    if (b.code) return `<p style="margin:0 0 16px;padding:14px 18px;border:1px dashed ${BRAND.coin};border-radius:12px;font:700 22px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:2px;color:${BRAND.coin};text-align:center">${esc(b.code)}</p>`;
    if (b.list) return `<ul style="margin:0 0 16px;padding-left:20px;font:400 16px/1.6 ${BRAND.font};color:${BRAND.soft}">${b.list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    return '';
  }).join('\n');
  const legal = [f.legalEntity || BRAND.name, f.postalAddress].filter(Boolean).map(esc).join(' · ');
  const foot = [
    m.category === 'staff' ? 'You get this because you are on the PiggyBank team.' : 'You get this because you used piggybank.cards.',
    f.supportEmail ? `Questions: ${f.supportEmail}` : null
  ].filter(Boolean).map(esc).join(' ');
  const unsub = m.unsubscribeUrl ? `<br><a href="${esc(m.unsubscribeUrl)}" style="color:${BRAND.soft}">Unsubscribe</a>` : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${esc(m.subject)}</title></head>
<body style="margin:0;background:${BRAND.ink}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(m.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.ink}"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 20px;font:800 22px/1 ${BRAND.font};color:${BRAND.text}"><span style="color:${BRAND.pink}">Piggy</span>Bank<span style="display:inline-block;width:8px;height:8px;margin-left:6px;border-radius:50%;background:${BRAND.coin}"></span></td></tr>
<tr><td style="background:${BRAND.surface};border:1px solid ${BRAND.line};border-top:3px solid ${BRAND.pink};border-radius:16px;padding:32px 28px">
${body}
</td></tr>
<tr><td style="padding:20px 4px 0;font:400 12px/1.6 ${BRAND.font};color:${BRAND.soft}">${legal}<br>${foot}${unsub}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [...m.blocks.map((b) => b.h ?? b.p ?? (b.button ? `${b.button.label}: ${b.button.href}` : b.code ? `Code: ${b.code}` : b.list ? b.list.map((x) => `- ${x}`).join('\n') : '')),
    '', [f.legalEntity || BRAND.name, f.postalAddress].filter(Boolean).join(', '), m.unsubscribeUrl ? `Unsubscribe: ${m.unsubscribeUrl}` : ''].filter((x) => x !== undefined).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  return { subject: m.subject, html, text };
}
