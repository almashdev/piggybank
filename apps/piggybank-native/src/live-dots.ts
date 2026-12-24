// The Live map's dots for a phone that cannot draw the street map: one dot a place, on the same flat grid of the world as
// the kit's visitor map. The last 24 hours, as its card says. Counts only, never a person.
export interface MapPin { lat: number | null; lng: number | null; city: string | null; country: string | null; live: boolean; level: string | null; at?: string | null }
export interface LiveMapData { live_now: number; today: number; pins: MapPin[] }
export const MAP_W = 720, MAP_H = 360;
export interface Dot { code: string; name: string; x: number; y: number; r: number; live: number; day: number; hot: number }
export function dotsOf(pins: MapPin[], now = Date.now()): Dot[] {
  const by = new Map<string, Dot>();
  for (const p of pins) {
    if (p.lat === null || p.lng === null || !(p.live || now - Date.parse(p.at ?? '') < 86_400_000)) continue;
    const code = `${p.city ?? ''}|${p.country ?? ''}|${p.city ? '' : `${p.lat},${p.lng}`}`;
    const d = by.get(code) ?? { code, name: p.city ?? p.country ?? 'A visitor', x: (p.lng + 180) * 2, y: (90 - p.lat) * 2, r: 0, live: 0, day: 0, hot: 0 };
    d.live += p.live ? 1 : 0; d.day += 1; d.hot += p.level === 'hot' ? 1 : 0; d.r = Math.min(8.5, 4 + Math.sqrt(d.day));
    by.set(code, d);
  }
  return [...by.values()].sort((a, b) => a.live - b.live);
}
