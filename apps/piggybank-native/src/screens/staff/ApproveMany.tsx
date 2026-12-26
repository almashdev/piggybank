import { PickMany } from '../../ui/pick';
import { label, when } from '../../staff';

/** A post of the approval queue, as far as approving it goes. */
interface Post { id: string; title: string; channel_name: string; at: string; status: string; final_text: string; thread?: string[]; hash: string; second_needed: boolean; mine_approved: boolean; approve_why?: string | null; lint: { errors: unknown[] }; media?: { type: 'image' | 'video' } | null }
/** A post this person can approve now. The database decides again. */
export const canApprove = (v: Post): boolean => ['draft', 'review', 'changes'].includes(v.status) && !v.mine_approved && !v.approve_why;

/** Approve the exact text of several posts at once. Each one goes with the hash of the text on the screen, so a text that changed meanwhile is refused and named. */
export function ApproveMany({ open, onClose, posts, onDone }: { open: boolean; onClose: () => void; posts: Post[]; onDone: () => void }) {
  return <PickMany open={open} onClose={onClose} title="Approve several posts" onDone={onDone} choices={[{ act: 'social_decide', label: 'Approve {n} selected', with: { decision: 'approve' }, ask: 'You approve the exact text of {n} posts as shown here. They go out at their times.' }]}
    rows={posts.map((v) => ({ id: v.id, title: `${v.channel_name}, ${when(v.at)}`, full: true, send: { hash: v.hash }, detail: [`${v.title}, ${label(v.status)}${v.second_needed ? ', needs two approvals' : ''}${v.lint.errors.length ? ', fix first' : ''}${v.media ? `, with ${v.media.type === 'video' ? 'a video' : 'an image'}: open the post to see it` : ''}`, v.final_text, ...(v.thread ?? [])].join('\n\n') }))} />;
}
