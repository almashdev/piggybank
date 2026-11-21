import '@kit/learn/learn.css';
import { learnError, type StudySection } from '@kit/learn/index.ts';
import { LearnNotice, StudyView } from '@kit/learn/ui.tsx';
import { requireAgreement, requireStaff } from '@/lib/server/session';
import { learn, LEARN } from '@/features/learn/server';
import { learnQuiz, learnSeen } from '@/features/learn/actions';

export const metadata = { title: 'Academy' };
export default async function AcademySectionPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string }> }) {
  const staff = await requireStaff(LEARN.academy);
  await requireAgreement();
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  let section: StudySection | null = null; let refused: string | null = null;
  try { section = await learn.section(staff.staff_id, slug); } catch (e) { refused = learnError(e); }
  if (!section) return <div className="lr"><p><a href={LEARN.academy}>Academy</a></p><LearnNotice error={refused} /></div>;
  return <StudyView section={section} base={LEARN.academy} quiz={learnQuiz} seen={learnSeen} error={sp.error} />;
}
