'use client';
import { createUploads, formSender, type Sender, type Words } from '@almash/kit/uploads';
import { bugReportFinisher, bugShotSender } from '@almash/kit/bug-report/queue';

// Files sent behind the person (REQ-112). Two queues, because a cardholder and a team member may use one browser side by side.
// Groups hold ids only. Every Sign out goes through SignOutForm, which empties them. What a cardholder sends can show card or
// bank details, so their pickers use keep={false}: those files are never written to the device.
const s = (n: number) => `${n} file${n === 1 ? '' : 's'}`;
const WORDS: Partial<Words> = { choose: 'Choose files', photo: (n) => `file ${n}`, tray: (n) => `Sending ${s(n)}`, allSent: (n) => `${s(n)} sent.` };
export const PHOTO_OR_PDF = 'image/*,application/pdf';

const evidenceForm = formSender('/account/evidence');
/** Without a label of its own a file goes by its name. */
const evidence: Sender = (job, ctx) => evidenceForm({ ...job, args: { ...job.args, label: job.args.label || job.name.replace(/\.[^.]+$/, '') } }, ctx);
export const uploads = createUploads({ name: 'piggybank-account', senders: { evidence, support: formSender('/account/support') }, words: WORDS });
export const staffUploads = createUploads({ name: 'piggybank-staff', senders: { social: formSender('/staff/social/media'), 'bug-shot': bugShotSender() },
  finishers: { 'bug-report': bugReportFinisher() }, words: WORDS });
staffUploads.parallel = 1;   // the files of a carousel stand in the order they were picked
