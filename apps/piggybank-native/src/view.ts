// A team member looks at one cardholder's account, read only (the website's "View account"). While it lasts, the card pages ask with
// the view's own token, which lives in memory only: closing the app ends the view here, and the server ends it by itself. Nothing seen
// in a view is kept on the phone (src/offline.ts).
export interface Viewing { id: string; name: string; token: string }
let now: Viewing | null = null;
export const viewing = (): Viewing | null => now;
export function setViewing(v: Viewing | null): void { now = v; }
/** The token of the card pages: the view's while there is one, otherwise the person's own. */
export const cardToken = (own: () => Promise<string | null>) => async (): Promise<string | null> => now?.token ?? own();
