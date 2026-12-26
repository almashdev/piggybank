import 'server-only';
import { staffRoutes } from './mobile-staff';
import { publicRoutes } from './mobile-public';
import { accountRoutes } from './mobile-account';
import { adminRoutes } from './mobile-admin';
import { glanceRoutes } from './mobile-glance';
import { voiceRoutes } from './mobile-voice';

// The mobile API is split by area so work on one area never touches another's file. Each handler gets the request,
// the path after /api/m/v1 and the parsed body; it returns the data to send, or undefined when the route is not its own.
export type Ext = (req: Request, path: string[], body: Record<string, unknown>) => Promise<unknown | undefined>;
const all: Ext[] = [glanceRoutes, voiceRoutes, staffRoutes, publicRoutes, accountRoutes, adminRoutes];
export async function extensions(req: Request, path: string[], body: Record<string, unknown>): Promise<unknown | undefined> {
  for (const h of all) { const r = await h(req, path, body); if (r !== undefined) return r; }
  return undefined;
}
