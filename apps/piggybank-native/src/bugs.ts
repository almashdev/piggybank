import type { Bug } from './screens/staff/api';
/** The words of a bug report, as on the website. */
export const STATUS: Record<Bug['status'], string> = { new: 'New', triaged: 'Triaged', fixed: 'Fixed', wont_fix: "Won't fix" };
export const SEVERITY: Record<Bug['severity'], string> = { blocks_work: 'Blocks my work', annoying: 'Annoying', cosmetic: 'Cosmetic' };
