// Points and dollars, the same sums the database makes (app._pts_value rounds down; an order needs the points that cover it).
export const pointsValue = (points: number, pointCents: number): number => Math.floor(Math.round(points * pointCents * 1e6) / 1e6);
export const pointsFor = (cents: number, pointCents: number): number => Math.ceil(Math.round((cents / pointCents) * 1e6) / 1e6);
