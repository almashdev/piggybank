'use client';
import '@almash/kit/src/guide-me/guide-me.css';
import { GuideMe } from '@almash/kit/src/guide-me/GuideMe.tsx';
import { FLOWS } from './flows';

// Guide me (0039, as the Almash site has it): in the staff side menu for each role's workflows, and in the cardholder
// portal for theirs (the run is kept for the signed-in person by /api/guide-me).
const BASES = [''];
export function StaffGuide({ role, admin }: { role: string; admin: boolean }) {
  return <GuideMe flows={FLOWS} portal="staff" admin={admin} functions={[role]} bases={BASES} buttonClass="btn btn--sm" quietClass="btn btn--sm" />;
}
export function HolderGuide() {
  return <GuideMe flows={FLOWS} portal="account" people="holder" bases={BASES} endpoint="/api/guide-me?as=holder" buttonClass="btn" quietClass="btn" />;
}
