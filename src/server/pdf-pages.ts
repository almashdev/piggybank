import 'server-only';
import path from 'node:path';
import type { PageText } from '@almash/kit/src/sign-docs/model.ts';
import { pageShapes, readPages, type PdfDoc } from '@almash/kit/src/sign-docs/pdf-view.ts';

// The pages of a PDF as pictures, and the words on them, for the app: a phone app has no PDF viewer of its own that places can be put
// on. The website draws the same file in the browser (kit sign-docs). pdf.js and its canvas load only when a document is opened.
const WIDE = 1000, TALL = 3000;
type Page = Awaited<ReturnType<PdfDoc['getPage']>> & { cleanup(): void };
type Open = PdfDoc & { getPage(n: number): Promise<Page>; destroy(): Promise<void> };
// one PDF at a time: a large scan takes memory, and the site answers its visitors in between
let line: Promise<unknown> = Promise.resolve();
// a page that never ends gives its place back: the next document is not stopped by it
const LIMIT_MS = 30_000;
const timed = <T>(run: Promise<T>): Promise<T> => { let t: NodeJS.Timeout; return Promise.race([run, new Promise<never>((_, no) => { t = setTimeout(() => no(new Error('this PDF takes too long to draw')), LIMIT_MS); })]).finally(() => clearTimeout(t)); };
function inLine<T>(work: () => Promise<T>): Promise<T> { const go = () => timed(work()), r = line.then(go, go); line = r.catch(() => undefined); return r; }

async function withPdf<T>(bytes: Uint8Array, work: (d: Open) => Promise<T>): Promise<T> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), home = path.join(process.cwd(), 'node_modules/pdfjs-dist');
  // pdf.js keeps the bytes it is given, so it gets its own copy
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0,
    maxImageSize: 40_000_000, canvasMaxAreaInBytes: 160_000_000,   // a small file can hold a picture of gigabytes: one this large is left out
    standardFontDataUrl: `${home}/standard_fonts/`, cMapUrl: `${home}/cmaps/`, cMapPacked: true }).promise as unknown as Open;
  try { return await work(doc); } finally { await doc.destroy().catch(() => undefined); }
}
/** Height over width of each page, and, when asked, the words and form fields the finder reads. */
export const pdfLook = (bytes: Uint8Array, words: boolean): Promise<{ shapes: number[]; text: PageText[] }> => inLine(() => withPdf(bytes, async (d) => ({ shapes: await pageShapes(d), text: words ? await readPages(d) : [] })));
/** One page as a JPEG, 1000 points wide. Null: the PDF has no such page. */
export const pdfPage = (bytes: Uint8Array, n: number): Promise<Uint8Array | null> => inLine(() => withPdf(bytes, async (d) => {
  if (!Number.isInteger(n) || n < 1 || n > d.numPages) return null;
  const page = await d.getPage(n), one = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: Math.min(WIDE / one.width, TALL / one.height) });
  const { createCanvas } = await import('@napi-rs/canvas');
  const canvas = createCanvas(Math.max(1, Math.round(view.width)), Math.max(1, Math.round(view.height))), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx as unknown as CanvasRenderingContext2D, viewport: view }).promise;
  return canvas.encode('jpeg', 82);
}));
