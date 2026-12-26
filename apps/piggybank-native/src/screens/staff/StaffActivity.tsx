import { useAuth } from '../../auth';
import { door } from '../../session';
import { when } from '../../staff';
import { StaffList, useGo } from './kit';

interface A { at: string; kind: string; summary: string; url: string | null; actor: string | null }

export function StaffActivity() {
  const go = useGo(), { staff } = useAuth(), admin = staff?.role === 'admin' || staff?.role === 'super_admin';
  return (
    <StaffList title="Activity" purpose="What happened, and who did it." topics={['activity']} load={() => door.read<A[]>('staff', 'activity')} empty="Nothing has happened yet."
      rows={(rows) => rows.map((a) => ({ id: a.at + a.kind + a.summary, title: a.summary, detail: a.actor ?? 'The site', trailing: when(a.at), onPress: a.url && (admin || !a.url.startsWith('/admin')) ? () => { go(a.url); } : undefined }))} />
  );
}
