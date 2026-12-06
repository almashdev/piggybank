import '@almash/kit/src/learn/learn.css';
import { AcademyHomeView } from '@almash/kit/src/learn/ui.tsx';
import { requireStaff } from '@/lib/server/session';
import { learn, LEARN } from '@/features/learn/server';

export const metadata = { title: 'Academy' };
export default async function AcademyPage() {
  const staff = await requireStaff(LEARN.academy);
  return <AcademyHomeView home={await learn.home(staff.staff_id)} base={LEARN.academy} setup={LEARN.setup} />;
}
