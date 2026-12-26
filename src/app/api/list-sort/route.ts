import { listSortRoute } from '@almash/kit/list';
import { getSession } from '@/lib/server/session';
import { saveSort } from '@/server/list-sorts';

// The sort a team member picks above a list (REQ-112): theirs only, kept for every device.
export const POST = listSortRoute({ who: async () => { const s = await getSession(); return s?.aal === 'aal2' ? s.staff_id : null; }, save: saveSort });
