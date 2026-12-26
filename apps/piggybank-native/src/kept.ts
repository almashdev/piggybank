// The public pages that open again without a signal once they were opened before (the sealed files are the kit's, for seven
// days). Not the page of a link with a key in it, not the service status (an old answer would be wrong), and nothing of a
// portal. What a cardholder saw is kept apart from them, in offline.ts.
export const KEEP = [/^\/page(?:\/(?!status(?:\/|$)|unsubscribe(?:\/|$)|play(?:\/|$)|search(?:\/|$)|partners(?:\/|$)|investor)[^?]*)?$/, /^\/public\/shell$/];
/** A copy older than this is not shown. */
export const COPY_DAYS = 7;
export const fresh = (iso: string, now = Date.now()): boolean => { const t = Date.parse(iso); return t <= now + 86_400_000 && now - t < COPY_DAYS * 86_400_000; };
