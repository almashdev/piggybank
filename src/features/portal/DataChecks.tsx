import { stop } from '@almash/kit/time';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DataCheckPopup } from '@almash/kit/data-checks/popup';
import { readIssues, type DataIssue } from '@almash/kit/data-checks';
import { Do, when } from './ui';

// Data checks (REQ-029, migration 0056) on the staff pages: the kit pop-up with the staff answers on each warning, and the
// reminder that tells the person what to fix (portal update, push, the bot and email; once a day per record).
export type Subject = 'cardholder' | 'business';
export function staffAnswers(issues: readonly DataIssue[], subjectId: string, path: string): Record<string, ReactNode> {
  return Object.fromEntries(issues.filter((i) => i.severity !== 'blocking').map((i) => [i.key, <div className="row" key={i.key}>
    <Do name="data_check_answer" path={path} set={{ key: i.key, subject_id: subjectId, answer: 'later' }} submit="Remind me later" done="Put off for now." />
    <Do name="data_check_answer" path={path} set={{ key: i.key, subject_id: subjectId, answer: 'correct' }} submit="It is correct" done="Saved.">
      <label className="fl"><span>Why it is correct</span><input className="input" name="reason" required minLength={5} maxLength={300} /></label></Do>
  </div>]));
}
/** `may`: false when a reminder went out in the last day, or a business has nobody to remind. */
export const RemindButton = ({ subject, id, path, may }: { subject: Subject; id: string; path: string; may: boolean }) => !may
  ? <p className="hint">{subject === 'business' ? 'No reminder can go out now: one went out in the last day, or this business has no admin yet.' : 'A reminder went out in the last day. You can send the next one tomorrow.'}</p>
  : <Do name="data_check_remind" path={path} set={{ subject, id }} submit="Remind them what to fix" done="Reminder sent." />;

/** The pop-up on a record's staff page. */
export function StaffDataCheck({ issues, who, subject, id, path, may }: { issues: unknown; who: string; subject: Subject; id: string; path: string; may: boolean }) {
  const list = readIssues(issues);
  return <DataCheckPopup issues={list} who={who} answers={staffAnswers(list, id, path)}><RemindButton subject={subject} id={id} path={path} may={may} /></DataCheckPopup>;
}

export interface CheckRow { id: string; name: string; slug?: string; issues: DataIssue[]; reminded_at: string | null; remind: boolean }
/** One record on the Data checks list: its issues, the answers and the reminder. */
export function CheckCard({ row, subject, path }: { row: CheckRow; subject: Subject; path: string }) {
  const list = readIssues(row.issues), answers = staffAnswers(list, row.id, path);
  return (<section className="panel" data-testid="data-check-row">
    <h3>{subject === 'cardholder' ? <Link href={`/staff/cardholders/${row.id}`}>{row.name}</Link> : row.name}</h3>
    {row.reminded_at && <p className="hint">Last reminder {stop(when(row.reminded_at))}</p>}
    <ul>{list.map((i) => <li key={i.key}><p>{i.severity === 'blocking' ? <strong>Must fix: </strong> : null}{i.message}</p><p className="hint">{i.fix}</p>{answers[i.key]}</li>)}</ul>
    <RemindButton subject={subject} id={row.id} path={path} may={row.remind} />
  </section>);
}
