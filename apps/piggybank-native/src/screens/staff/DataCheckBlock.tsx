import { H2, Note, P } from '../../ui/ui';
import { DoForm, Tap } from './kit';

// Data checks (REQ-029) on a team screen, as the site's pop-up: each issue with its fix, Remind me later and It is
// correct (with the reason) on a warning, and the reminder that tells the person what to fix (once a day).
export interface CheckIssue { key: string; severity: string; message: string; fix: string }
export function DataCheckBlock({ issues, subject, id, onDone, may, title = true }: { issues: CheckIssue[] | null | undefined; subject: 'cardholder' | 'business'; id: string; onDone: () => void; /** false when a reminder went out in the last day, or a business has nobody to remind */ may: boolean; title?: boolean }) {
  if (!issues?.length) return null;
  const blocking = issues.some((i) => i.severity === 'blocking');
  return (<>
    {title ? <H2>{blocking ? 'Fix before going on' : 'Please check'}</H2> : null}
    {issues.map((i) => i.severity === 'blocking'
      ? <Note key={i.key} kind="bad">{`Must fix: ${i.message} ${i.fix}`}</Note>
      : <Note key={i.key} kind="warn">{`${i.message} ${i.fix}`}</Note>)}
    {issues.filter((i) => i.severity !== 'blocking').map((i) => (<DataCheckAnswers key={`a-${i.key}`} k={i.key} id={id} onDone={onDone} />))}
    {may ? <Tap title="Remind them what to fix" name="data_check_remind" set={{ subject, id }} done="Reminder sent." onDone={onDone} />
      : <P quiet>{subject === 'business' ? 'No reminder can go out now: one went out in the last day, or this business has no admin yet.' : 'A reminder went out in the last day. You can send the next one tomorrow.'}</P>}
  </>);
}
function DataCheckAnswers({ k, id, onDone }: { k: string; id: string; onDone: () => void }) {
  return (<>
    <Tap title="Remind me later" name="data_check_answer" set={{ key: k, subject_id: id, answer: 'later' }} done="Put off for now." onDone={onDone} />
    <DoForm name="data_check_answer" set={{ key: k, subject_id: id, answer: 'correct' }} fields={[{ name: 'reason', label: 'Why it is correct', required: true, min: 5, max: 300 }]} submit="It is correct" done="Saved." kind="quiet" onDone={onDone} />
  </>);
}
