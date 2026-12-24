/** The rows of the Bank of Canada's answer: [{ d: day, FXUSDCAD: { v: rate } }]. Anything else is no rate at all. */
export function bankRates(j: unknown): Array<{ day: string; rate: string }> {
  const o = (j as { observations?: unknown })?.observations;
  return (Array.isArray(o) ? o : []).flatMap((x: { d?: unknown; FXUSDCAD?: { v?: unknown } }) => (typeof x?.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.d) && typeof x.FXUSDCAD?.v === 'string' && /^\d+(\.\d+)?$/.test(x.FXUSDCAD.v) ? [{ day: x.d, rate: x.FXUSDCAD.v }] : []));
}
