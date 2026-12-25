/** A request body of at most `max` bytes, or null when it is longer. It stops reading at the limit, so a caller nobody
 *  has checked yet cannot make the server hold a large body in memory. */
export async function readBody(req: Request, max: number): Promise<Buffer | null> {
  if (Number(req.headers.get('content-length') ?? 0) > max) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel().catch(() => undefined); return null; }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

/** The most a public route without an upload reads: 64 KB. */
export const MAX_PUBLIC_BODY = 65_536;

/** The JSON of a small request, or null when it is longer than the limit or no JSON. */
export async function readJson(req: Request, max = MAX_PUBLIC_BODY): Promise<unknown> {
  try { return JSON.parse((await readBody(req, max))?.toString('utf8') ?? 'null'); } catch { return null; }
}

/** The form of an upload of at most `max` bytes. 'large' when it is longer (also when the caller does not say how long it is), null when it is no form. */
export async function readForm(req: Request, max: number): Promise<FormData | 'large' | null> {
  const body = await readBody(req, max).catch(() => undefined);
  if (body === null) return 'large';
  const type = req.headers.get('content-type') ?? '';
  if (!body || !/^multipart\/form-data\b/i.test(type)) return null;
  return new Response(new Uint8Array(body), { headers: { 'content-type': type } }).formData().catch(() => null);
}
