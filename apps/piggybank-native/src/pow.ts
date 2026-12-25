// The bot check of the sign-in link (server: src/lib/auth/pow.ts): a number whose sha256(`${nonce}:${number}`) starts with the
// asked count of zero bits. Pure TypeScript, so node --test runs it. The nonce fills the first block of the hash, which is worked
// out once; each try then costs one block. The work is cut into short turns, so the screen keeps moving and typing stays smooth.
const K = new Int32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
const START = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19].map((x) => x | 0);
const W = new Int32Array(64);

/** One block of 16 words in W, added to the state h. */
function block(h: number[]): void {
  for (let i = 16; i < 64; i++) {
    const x = W[i - 15]!, y = W[i - 2]!;
    W[i] = (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)) + W[i - 7]! + W[i - 16]!;
  }
  let a = h[0]!, b = h[1]!, c = h[2]!, d = h[3]!, e = h[4]!, f = h[5]!, g = h[6]!, k = h[7]!;
  for (let i = 0; i < 64; i++) {
    const t = (k + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i]! + W[i]!) | 0;
    const u = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    k = g; g = f; f = e; e = (d + t) | 0; d = c; c = b; b = a; a = (t + u) | 0;
  }
  h[0] = (h[0]! + a) | 0; h[1] = (h[1]! + b) | 0; h[2] = (h[2]! + c) | 0; h[3] = (h[3]! + d) | 0; h[4] = (h[4]! + e) | 0; h[5] = (h[5]! + f) | 0; h[6] = (h[6]! + g) | 0; h[7] = (h[7]! + k) | 0;
}
const put = (text: string, from: number, at: number) => { for (let i = from; i < text.length; i++, at++) W[at >> 2] = W[at >> 2]! | (text.charCodeAt(i) << (24 - (at & 3) * 8)); };
/** The first word of a hash has n zero bits in front (n up to 32: more is never asked). */
const enough = (word: number, bits: number) => bits <= 0 || (word >>> (32 - bits)) === 0;

/** Tries one number after another. next(n) makes n tries and gives the answer, or null to go on. */
export function solver(nonce: string, bits: number): { next: (n: number) => string | null; tries: () => number } {
  const head = `${nonce}:`, whole = head.length >> 6, first = START.slice(), h = START.slice();
  if (/[^\x20-\x7e]/.test(nonce) || (head.length & 63) > 39 || bits > 32) throw new Error('This check cannot be done here.');
  for (let b = 0; b < whole; b++) { W.fill(0); put(head.slice(b * 64, b * 64 + 64), 0, 0); block(first); }
  const rest = head.slice(whole * 64);
  let i = 0;
  return {
    tries: () => i,
    next: (n) => {
      for (const end = i + n; i < end; i++) {
        const text = rest + i;
        W.fill(0, 0, 16); put(text, 0, 0); put('\x80', 0, text.length); W[15] = (whole * 64 + text.length) * 8;
        for (let j = 0; j < 8; j++) h[j] = first[j]!;
        block(h);
        if (enough(h[0]!, bits)) return String(i);
      }
      return null;
    }
  };
}
const rest = () => new Promise<void>((ok) => { setTimeout(ok, 0); });
/** Solves in turns of about 12 ms with a pause for the screen after each. `stop` ends it early (the screen closed). */
export async function solve(nonce: string, bits: number, o: { stop?: () => boolean; now?: () => number; pause?: () => Promise<void> } = {}): Promise<string | null> {
  const s = solver(nonce, bits), now = o.now ?? Date.now, pause = o.pause ?? rest;
  for (;;) {
    for (const end = now() + 12; now() < end;) { const got = s.next(64); if (got !== null) return got; }
    if (o.stop?.()) return null;
    await pause();
  }
}

export interface Challenge { nonce: string; bits: number; expires_in: number }
export interface Solved { nonce: string; solution: string }
/** The check behind the sign-in form: the work starts while the person types, and one answer is used for one email. */
export function linkCheck(ask: () => Promise<{ ok: true; data: Challenge } | { ok: false }>, o: { now?: () => number; pause?: () => Promise<void> } = {}) {
  const now = o.now ?? Date.now;
  let job: Promise<(Solved & { until: number }) | null> | null = null, over = false;
  const work = async () => {
    const r = await ask();
    if (!r.ok) return null;
    // ten seconds are kept for the way to the server
    const until = now() + (r.data.expires_in - 10) * 1000;
    const solution = await solve(r.data.nonce, r.data.bits, { stop: () => over || now() > until, pause: o.pause, now: o.now }).catch(() => null);
    return solution === null ? null : { nonce: r.data.nonce, solution, until };
  };
  const warm = () => (job ??= work());
  return {
    warm,
    /** The answer for one email, made again when the last one is too old. Null when there is none: the server then uses its smaller limit. */
    take: async (): Promise<Solved | null> => {
      let got = await warm(); job = null;
      if (!got || got.until < now()) { got = await warm(); job = null; }
      return got ? { nonce: got.nonce, solution: got.solution } : null;
    },
    stop: () => { over = true; }
  };
}
