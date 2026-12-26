'use client';
import '@almash/kit/src/guide-me/guide-me.css';
import '@almash/kit/bug-report/bug-report.css';
import { BugReportButton } from '@almash/kit/bug-report/button';
import { GuideMe } from '@almash/kit/src/guide-me/GuideMe.tsx';
import { staffUploads } from '@/features/uploads/queue';
import { FLOWS } from './flows';

// Guide me (0039) and Report a bug (0054): in the staff side menu for each role's workflows, and in the cardholder
// portal for theirs (the run is kept for the signed-in person by /api/guide-me).
const BASES = [''];
export function StaffGuide({ role, admin }: { role: string; admin: boolean }) {
  return <GuideMe flows={FLOWS} portal="staff" admin={admin} functions={[role]} bases={BASES} buttonClass="btn btn--sm" quietClass="btn btn--sm" />;
}
/** Report a bug (0054, the kit's button and dialog), its pictures through the team's upload queue: in the staff side menu, a left-edge tab on a phone (kit bug-report.css under 48rem). */
export function StaffBugReport() {
  return <BugReportButton uploads={staffUploads} portal="staff" mineHref="/staff/bug-reports" buttonClass="btn btn--sm" primaryClass="btn btn--primary" />;
}
export function HolderGuide() {
  return <GuideMe flows={FLOWS} portal="account" people="holder" bases={BASES} endpoint="/api/guide-me?as=holder" buttonClass="btn" quietClass="btn" />;
}
