import { CONTENT_END, CONTENT_START } from '@almash/kit/email';
import { esc, type Mail, type Rendered } from './layout.ts';

// Emails a licensee's customers get about an order at that licensee (white label): the licensee's name, logo, colour and sender. The
// database gives the brand only when the licensee is active, on the white-label plan and its sending domain is verified.
export interface EmailBrand { name: string; logo_url: string | null; color: string | null }
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
/** Black or white, whichever reads better on the colour. */
export function inkOn(hex: string): '#111111' | '#ffffff' {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.179 ? '#111111' : '#ffffff';
}
export function renderLicensee(m: Mail, b: EmailBrand): Rendered {
  const color = /^#[0-9a-f]{6}$/i.test(b.color ?? '') ? b.color! : '#333333', name = esc(b.name);
  const logo = b.logo_url && /^https:\/\//.test(b.logo_url) ? `<img src="${esc(b.logo_url)}" alt="${name}" height="36" style="display:block;height:36px;max-width:220px;border:0">` : `<span style="font:800 22px/1.2 ${FONT};color:#111111">${name}</span>`;
  const body = m.blocks.map((x) => x.h ? `<h1 style="margin:0 0 16px;font:700 24px/1.25 ${FONT};color:#111111">${esc(x.h)}</h1>` : x.p ? `<p style="margin:0 0 16px;font:400 16px/1.6 ${FONT};color:#444444">${esc(x.p)}</p>`
    : x.button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0"><tr><td style="background:${color};border-radius:8px"><a href="${esc(x.button.href)}" style="display:inline-block;padding:14px 28px;color:${inkOn(color)};font-weight:700;text-decoration:none;font-family:${FONT}">${esc(x.button.label)}</a></td></tr></table>`
      : x.code ? `<p style="margin:0 0 16px;padding:14px 18px;border:1px dashed ${color};border-radius:8px;font:700 22px/1.2 ui-monospace,Menlo,Consolas,monospace;color:#111111;text-align:center">${esc(x.code)}</p>`
        : x.list ? `<ul style="margin:0 0 16px;padding-left:20px;font:400 16px/1.6 ${FONT};color:#444444">${x.list.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '').join('\n');
  const foot = `You get this because you placed an order with ${b.name}.`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(m.subject)}</title></head>
<body style="margin:0;background:#f4f4f5"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(m.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 20px">${logo}</td></tr>
<tr><td style="background:#ffffff;border:1px solid #e4e4e7;border-top:3px solid ${color};border-radius:12px;padding:32px 28px">
${CONTENT_START}${body}${CONTENT_END}
</td></tr>
<tr><td style="padding:20px 4px 0;font:400 12px/1.6 ${FONT};color:#666666">${name}<br>${esc(foot)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [...m.blocks.map((x) => x.h ?? x.p ?? (x.button ? `${x.button.label}: ${x.button.href}` : x.code ? `Code: ${x.code}` : (x.list ?? []).map((i) => `- ${i}`).join('\n'))), b.name, foot].join('\n\n');
  return { subject: m.subject, html, text };
}
/** The From line of a licensee's mail, or null for ours. The name is cleaned: it was typed by a person. */
export function licenseeFrom(name: string | null | undefined, address: string | null | undefined): string | null {
  if (!address || !/^[a-z0-9][a-z0-9._-]*@[a-z0-9.-]+$/i.test(address)) return null;
  const n = (name ?? '').replace(/["\\<>\r\n]/g, '').trim();
  return n ? `"${n}" <${address}>` : address;
}
