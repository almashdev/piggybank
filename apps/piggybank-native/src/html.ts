// The guide's HTML (made by the kit's guide Markdown, which escapes what the author typed) as native blocks.
// A small reader for the few tags the kit writes: headings, paragraphs, lists, boxes, tables, flows and pictures.
export type Span = { t: string; b?: boolean; i?: boolean };
export type Block =
  | { k: 'h'; level: 2 | 3; spans: Span[] }
  | { k: 'p'; spans: Span[] }
  | { k: 'li'; n: number | null; spans: Span[] }
  | { k: 'box'; warn: boolean; label: string; spans: Span[] }
  | { k: 'row'; head: boolean; cells: string[] }
  | { k: 'img'; src: string; alt: string };

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const decode = (s: string): string => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
const attr = (tag: string, name: string) => { const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag); return m ? decode(m[1]!) : ''; };
const squash = (spans: Span[]): Span[] => {
  const out: Span[] = [];
  for (const s of spans) { const t = s.t.replace(/\s+/g, ' '); if (!t) continue; const last = out[out.length - 1]; if (last && !!last.b === !!s.b && !!last.i === !!s.i) last.t += t; else out.push({ ...s, t }); }
  if (out[0]) out[0].t = out[0].t.replace(/^ /, '');
  const l = out[out.length - 1]; if (l) l.t = l.t.replace(/ $/, '');
  return out.filter((s) => s.t);
};

export function htmlBlocks(html: string): Block[] {
  const out: Block[] = [];
  const parts = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').split(/(<[^>]+>)/);
  let spans: Span[] = []; let bold = 0, ital = 0;
  let cur: 'h2' | 'h3' | 'p' | 'li' | 'box' | 'cell' | null = null;
  let ol: number | null = null; let warn = false; let label = ''; let inLabel = false; let skip = false; let head = false; let cells: string[] = []; let cell = '';
  const flush = () => {
    const sp = squash(spans); spans = [];
    if (!sp.length) return;
    if (cur === 'h2' || cur === 'h3') out.push({ k: 'h', level: cur === 'h2' ? 2 : 3, spans: sp });
    else if (cur === 'li') out.push({ k: 'li', n: ol === null ? null : ol++, spans: sp });
    else if (cur === 'box') out.push({ k: 'box', warn, label, spans: sp });
    else out.push({ k: 'p', spans: sp });
  };
  for (const part of parts) {
    if (!part) continue;
    if (part[0] !== '<') {
      if (skip) continue;
      const t = decode(part);
      if (inLabel) label += t; else if (cur === 'cell') cell += t; else spans.push({ t, ...(bold > 0 ? { b: true } : {}), ...(ital > 0 ? { i: true } : {}) });
      continue;
    }
    const m = /^<(\/?)([a-z0-9]+)/i.exec(part);
    if (!m) continue;
    const close = m[1] === '/', tag = m[2]!.toLowerCase();
    if (tag === 'img' && !close) { const src = attr(part, 'src'); if (src) out.push({ k: 'img', src, alt: attr(part, 'alt') }); continue; }
    if (tag === 'b' || tag === 'strong') { bold += close ? -1 : 1; continue; }
    if (tag === 'em' || tag === 'i') { ital += close ? -1 : 1; continue; }
    if (tag === 'span' && close && skip) { skip = false; continue; }
    if (tag === 'span' && /gd-n\b|aria-hidden="true"/.test(part) && !close) { skip = true; continue; }   // the drawn step number: the list has its own
    if (tag === 'span' && /gd-lbl/.test(part) && !close) { inLabel = true; label = ''; continue; }
    if (tag === 'span' && close && inLabel) { inLabel = false; continue; }
    if (tag === 'h2' || tag === 'h3') { if (close) { flush(); cur = null; } else { flush(); cur = tag; } continue; }
    if (tag === 'p') { if (close) { flush(); cur = null; } else { flush(); cur = 'p'; } continue; }
    if (tag === 'ul') { flush(); ol = null; continue; }
    if (tag === 'ol') { if (!close) { flush(); const s = Number(attr(part, 'start')); ol = Number.isFinite(s) && s > 0 ? s : 1; } else { flush(); ol = null; } continue; }
    if (tag === 'li') { if (close) { flush(); cur = null; } else { flush(); cur = 'li'; } continue; }
    if (tag === 'aside') { if (close) { flush(); cur = null; label = ''; warn = false; } else { flush(); cur = 'box'; warn = /gd-box--warn/.test(part); label = ''; } continue; }
    if (tag === 'tr') { if (close) { if (cells.length) out.push({ k: 'row', head, cells }); cells = []; } else cells = []; continue; }
    if (tag === 'th' || tag === 'td') { if (close) { cells.push(cell.replace(/\s+/g, ' ').trim()); cell = ''; cur = null; } else { cur = 'cell'; head = tag === 'th'; cell = ''; } continue; }
  }
  flush();
  return out;
}
