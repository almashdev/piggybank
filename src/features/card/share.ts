// The spending ring: the five biggest kinds of shop and "Everything else". The colours pass the contrast and colour
// vision checks on the card surface (#15151d); the list beside the ring names every part, so colour is never alone.
const COLOURS = ['#e0368a', '#c98500', '#3987e5', '#199e70', '#9085e9'], REST = '#6b6880';
export interface Part { name: string; cents: number; before: number; colour: string }
export function share(cats: Array<{ category: string; cents: number; previous_cents: number }>): Part[] {
  const big = cats.slice(0, cats.length === 6 ? 6 : 5), rest = cats.slice(big.length);
  const parts = big.map((c, i) => ({ name: c.category, cents: c.cents, before: c.previous_cents, colour: COLOURS[i] ?? REST }));
  if (rest.length) parts.push({ name: 'Everything else', cents: rest.reduce((a, c) => a + c.cents, 0), before: rest.reduce((a, c) => a + c.previous_cents, 0), colour: REST });
  return parts;
}
