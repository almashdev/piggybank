import 'server-only';
import type { Ext } from './mobile-ext';

// Public pages for the app (no sign-in): GET /page/... returns blocks the native screens draw. Built by the public-pages slice.
export const publicRoutes: Ext = async () => undefined;
