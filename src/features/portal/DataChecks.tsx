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
      <input className="input" name="reason" aria-label="Why it is correct" placeholder="Why it is correct" required minLength={5} maxLength={300} /></Do>
  </div>]));
}
export const RemindButton = ({ subject, id, path }: { subject: Subject; id: string; path: string }) =>
  <Do name="data_check_remind" path={path} set={{ subject, id }} submit="Remind them what to fix" done="Reminder sent." />;

/** The pop-up on a record's staff page. */
export function StaffDataCheck({ issues, who, subject, id, path }: { issues: unknown; who: string; subject: Subject; id: string; path: string }) {
  const list = readIssues(issues);
  return <DataCheckPopup issues={list} who={who} answers={staffAnswers(list, id, path)}><RemindButton subject={subject} id={id} path={path} /></DataCheckPopup>;
}

export interface CheckRow { id: string; name: string; slug?: string; issues: DataIssue[]; reminded_at: string | null }
/** One record on the Data checks list: its issues, the answers and the reminder. */
export function CheckCard({ row, subject, path }: { row: CheckRow; subject: Subject; path: string }) {
  const list = readIssues(row.issues), answers = staffAnswers(list, row.id, path);
  return (<section className="panel" data-testid="data-check-row">
    <h3>{subject === 'cardholder' ? <Link href={`/staff/cardholders/${row.id}`}>{row.name}</Link> : row.name}</h3>
    {row.reminded_at && <p className="hint">Last reminder {when(row.reminded_at)}.</p>}
    <ul>{list.map((i) => <li key={i.key}><p>{i.severity === 'blocking' ? <strong>Must fix: </strong> : null}{i.message}</p><p className="hint">{i.fix}</p>{answers[i.key]}</li>)}</ul>
    <RemindButton subject={subject} id={row.id} path={path} />
  </section>);
}
