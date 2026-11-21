import '@kit/learn/learn.css';
import { AcademyHomeView } from '@kit/learn/ui.tsx';
import { requireAgreement, requireStaff } from '@/lib/server/session';
import { learn, LEARN } from '@/features/learn/server';

export const metadata = { title: 'Academy' };
export default async function AcademyPage() {
  const staff = await requireStaff(LEARN.academy);
  await requireAgreement();
  return <AcademyHomeView home={await learn.home(staff.staff_id)} base={LEARN.academy} setup={LEARN.setup} />;
}
