import { unsentRoute } from '@/server/unsent';

// A contact typed into a form that was not sent yet, "it was sent", and "forget it" (kit leads).
export const { POST } = unsentRoute;
