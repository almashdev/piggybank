import { CONTENT_END, CONTENT_START } from '@almash/kit/email';
import { BRAND, SAFE, type BrandFacts } from './brand.ts';

export const esc = (s: unknown): string => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export type Row = [label: string, value: string];
/** One block of an email. A link is a path on this site ("/account") or a full address (a one-time link, the bot). */
export interface Block { p?: string; h?: string; button?: { label: string; href: string }; code?: string; list?: string[]; rows?: Row[];
  /** lines that each open their own page, with a short word beside them ("3 hours", "late") */
  links?: Array<{ label: string; href: string; note?: string }> }
export interface Mail { subject: string; preheader: string; blocks: Block[]; category: 'transactional' | 'marketing' | 'staff'; unsubscribeUrl?: string;
  /** what the unsubscribe link says, when it is not "Unsubscribe" */
  unsubscribeLabel?: string;
  /** the security line in the footer: every email about an account, a sign-in or money */
  safe?: boolean;
  /** why this person gets it, when it is not the usual reason */
  why?: string }
export interface Rendered { subject: string; html: string; text: string }

/** Text a person wrote keeps its line breaks: an empty line starts a new paragraph, a single one stays a line break. */
export const paragraphs = (s: string): string[] => s.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/).map((x) => x.trim()).filter(Boolean);
const clean = (b: Block): boolean => (b.list ? b.list.length > 0 : b.rows ? b.rows.length > 0 : b.links ? b.links.length > 0 : true);
const rowsOf = (r: Row[]): Row[] => r.filter(([, v]) => v !== '');

/** One layout for every email: dark card, pink mark, footer with the reason, the legal line, the security line and unsubscribe. */
export function render(m: Mail, f: BrandFacts = {}): Rendered {
  const site = (f.site || BRAND.site).replace(/\/+$/, '');
  const at = (href: string) => (href.startsWith('/') ? site + href : href);
  const F = BRAND.font;
  const button = (b: { label: string; href: string }) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0"><tr><td bgcolor="${BRAND.pink}" style="background:${BRAND.pink};border-radius:999px"><a href="${esc(at(b.href))}" style="display:inline-block;padding:14px 28px;color:${BRAND.ink};font:700 16px/1.25 ${F};text-decoration:none">${esc(b.label)}</a></td></tr></table>`;
  const table = (rows: Row[]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;border-top:1px solid ${BRAND.line}">${rows.map(([k, v]) =>
    `<tr><td valign="top" style="padding:11px 12px 11px 0;border-bottom:1px solid ${BRAND.line};font:400 15px/1.45 ${F};color:${BRAND.soft}">${esc(k)}</td><td valign="top" align="right" style="padding:11px 0;border-bottom:1px solid ${BRAND.line};font:600 15px/1.45 ${F};color:${BRAND.text};word-break:break-word">${esc(v)}</td></tr>`).join('')}</table>`;
  const blocks = m.blocks.map((b) => (b.rows ? { ...b, rows: rowsOf(b.rows) } : b)).filter(clean);
  const body = blocks.map((b) => {
    if (b.h) return `<h1 style="margin:0 0 16px;font:700 24px/1.25 ${F};color:${BRAND.text};word-break:break-word">${esc(b.h)}</h1>`;
    if (b.p) return paragraphs(b.p).map((p) => `<p style="margin:0 0 16px;font:400 16px/1.6 ${F};color:${BRAND.soft};word-break:break-word">${esc(p).replace(/\n/g, '<br>')}</p>`).join('\n');
    if (b.button) return button(b.button);
    if (b.code) return `<p style="margin:0 0 16px;padding:14px 18px;border:1px dashed ${BRAND.coin};border-radius:12px;font:700 22px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:2px;color:${BRAND.coin};text-align:center;word-break:break-word">${esc(b.code)}</p>`;
    if (b.rows) return table(b.rows);
    if (b.links) return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;border-top:1px solid ${BRAND.line}">${b.links.map((x) => `<tr><td valign="top" style="padding:0;border-bottom:1px solid ${BRAND.line}"><a href="${esc(at(x.href))}" style="display:block;padding:13px 12px 13px 0;font:600 15px/1.45 ${F};color:${BRAND.text};text-decoration:underline;word-break:break-word">${esc(x.label)}</a></td><td valign="top" align="right" style="padding:13px 0;border-bottom:1px solid ${BRAND.line};font:400 14px/1.45 ${F};color:${x.note === 'late' ? BRAND.coin : BRAND.soft};white-space:nowrap">${esc(x.note ?? '')}</td></tr>`).join('')}</table>`;
    if (b.list) return `<ul style="margin:0 0 16px;padding-left:20px;font:400 16px/1.6 ${F};color:${BRAND.soft}">${b.list.map((x) => `<li style="margin:0 0 6px;word-break:break-word">${esc(x)}</li>`).join('')}</ul>`;
    return '';
  }).join('\n');
  const who = [f.legalEntity || BRAND.name, f.postalAddress].filter((x): x is string => !!x);
  const why = m.why ?? (m.category === 'staff' ? `You get this because you are on the ${BRAND.name} team.` : m.category === 'marketing' ? `You get this because you agreed to news from ${BRAND.name}.` : `You get this because you use ${BRAND.name}.`);
  const help = f.supportEmail ? `Questions: ${f.supportEmail}` : `Questions: ${site}/support`;
  const foot = [m.safe ? SAFE : '', why, help].filter(Boolean);
  const stop = m.unsubscribeLabel ?? 'Unsubscribe';
  const unsub = m.unsubscribeUrl ? `<br><a href="${esc(m.unsubscribeUrl)}" style="color:${BRAND.soft}">${esc(stop)}</a>` : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(m.subject)}</title><style>:root{color-scheme:dark;supported-color-schemes:dark}</style></head>
<body bgcolor="${BRAND.ink}" style="margin:0;padding:0;background:${BRAND.ink};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(m.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BRAND.ink}" style="background:${BRAND.ink}"><tr><td align="center" style="padding:28px 16px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;text-align:left">
<tr><td style="padding:0 0 16px"><a href="${esc(site)}" style="text-decoration:none;color:${BRAND.text};font:800 22px/44px ${F}"><img src="${esc(site + BRAND.logo)}" width="176" height="44" alt="${BRAND.name}" style="display:block;border:0;width:176px;height:44px;color:${BRAND.text}"></a></td></tr>
<tr><td bgcolor="${BRAND.surface}" style="background:${BRAND.surface};border:1px solid ${BRAND.line};border-top:3px solid ${BRAND.pink};border-radius:16px;padding:28px 24px 12px">
${CONTENT_START}${body}${CONTENT_END}
</td></tr>
<tr><td style="padding:20px 4px 0;font:400 13px/1.6 ${F};color:${BRAND.soft};word-break:break-word">${foot.map(esc).join('<br>')}<br>${who.map(esc).join(', ')}${unsub}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [...blocks.map((b) => b.h ?? (b.p ? paragraphs(b.p).join('\n\n') : b.button ? `${b.button.label}: ${at(b.button.href)}` : b.code ? `Code: ${b.code}` : b.rows ? b.rows.map(([k, v]) => `${k}: ${v}`).join('\n') : b.links ? b.links.map((x) => `- ${x.label}${x.note ? ` (${x.note})` : ''}: ${at(x.href)}`).join('\n') : b.list ? b.list.map((x) => `- ${x}`).join('\n') : '')),
    '--', foot.join('\n'), who.join(', '), m.unsubscribeUrl ? `${stop}: ${m.unsubscribeUrl}` : ''].filter(Boolean).join('\n\n').trim();
  return { subject: m.subject, html, text };
}
