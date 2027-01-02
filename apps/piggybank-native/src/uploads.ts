import { viewing } from './view';
import { useEffect, useRef, useState } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import { randomUUID } from 'expo-crypto';
import { appSender, createAppUploads } from '@almash/kit/native-app/uploads';
import { bugReportFinisher, sendBugForm, type SendBug } from '@almash/kit/native-app/BugReport';
import { Refused, type Sender } from '@almash/kit/uploads';
import { inTurn } from './turn';
import type { Picked } from './attach';
import { api, apiBase, build, door, getStaffToken, getToken, isSample } from './session';

// Files sent behind the person (REQ-112). One queue for the phone: a cardholder and a team member may both be signed in on it, so
// each file belongs to a side and leaves with that side's sign-out. What a cardholder sends can show card or bank details: it is
// added with keep: false, so the app keeps no copy of it.
type Side = 'card' | 'team';
const SIDE: Record<string, Side> = { evidence: 'card', support: 'card', social: 'team', 'bug-shot': 'team' };
type Who = { phone: string } & Partial<Record<Side, string>>;
const KEPT = `${FileSystem.documentDirectory}uploads-who.json`;   // this phone's own id, and whose files wait on it (ids only)
let kept: Promise<Who> | null = null;
const write = (w: Who) => FileSystem.writeAsStringAsync(KEPT, JSON.stringify(w)).catch(() => {});
const who = () => (kept ??= FileSystem.readAsStringAsync(KEPT).then((v) => JSON.parse(v) as Who).catch(async () => { const w: Who = { phone: `phone-${randomUUID()}` }; await write(w); return w; }));

/** Signed out: what this person was still sending goes, on the phone too. */
export async function dropFiles(side: Side, before = Infinity): Promise<void> {
  const w = await who();
  sure[side] = undefined;
  if (uploads.user === null) await uploads.setUser(w.phone);   // what an earlier visit left is read first
  // a bug report that waits for its pictures is always a team member's
  if (side === 'team') for (const f of uploads.finishes.filter((x) => x.kind === 'bug-report' && x.born < before)) uploads.discard(f.id);
  for (const x of [...uploads.jobs].filter((j) => SIDE[j.sender] === side && j.born < before)) uploads.remove(x.id);
  delete w[side]; await write(w);
}
/** The token files go out with, once it is known to be the token of the person who picked them. A session that ended waits for the
 *  same person; another person signing in clears the files first. */
const AGAIN = 'Sign in again, then press Retry.';
const sure: Partial<Record<Side, string>> = {}, since: Partial<Record<Side, number>> = {};
const tokenOf = (side: Side) => async (): Promise<string | null> => {
  if (side === 'card' && viewing()) throw new Error('view');   // the person's own files wait until the view of another account is closed
  const token = await (side === 'team' ? getStaffToken() : getToken());
  if (!token) throw new Refused(AGAIN);
  if (sure[side] !== token) {
    const me = side === 'team' ? await door.me() : await api.me();
    if (!me.ok) throw me.code === 'auth' ? new Refused(AGAIN) : new Error(me.code);
    const id = 'staff_id' in me.data ? me.data.staff_id : me.data.id, w = await who();
    // files picked before this sign-in, by somebody else or by nobody we know
    if (w[side] !== id && (w[side] || since[side])) await dropFiles(side, since[side]);
    w[side] = id; await write(w);
    sure[side] = token;
  }
  return token;
};

const headers = () => ({ 'x-pb-build': String(build) });
const send = (path: string, side: Side, field?: string): Sender => (isSample ? async () => ({}) : appSender({ url: `${apiBase}${path}`, getToken: tokenOf(side), headers, field }));
const evidence = send('/account/evidence/add', 'card');
/** Sends a team member's bug report, after its pictures. */
export const sendBug: SendBug = isSample ? async () => ({ ok: true }) : sendBugForm(`${apiBase}/staff/bug-report`, tokenOf('team'), headers);
const n = (c: number) => `${c} file${c === 1 ? '' : 's'}`;
export const uploads = createAppUploads({
  senders: {
    // without a label of its own a file goes by its name
    evidence: (job, ctx) => evidence({ ...job, args: { ...job.args, label: job.args.label || job.name.replace(/\.[^.]+$/, '').slice(0, 80) } }, ctx),
    support: send('/account/support/photo', 'card'),
    social: inTurn(() => uploads, send('/staff/social/media', 'team')),
    'bug-shot': send('/staff/bug-report', 'team', 'shot')
  },
  finishers: { 'bug-report': bugReportFinisher(sendBug) },
  words: { photo: (i) => `file ${i}`, tray: (c) => `Sending ${n(c)}`, allSent: (c) => `${n(c)} sent.`, big: (mb) => `The file is larger than ${mb} MB.` }
});
// One file at a time. The kit writes this again whenever the app is left or opened, so it is a value that cannot be written.
Object.defineProperty(uploads, 'parallel', { get: () => 1, set: () => {} });
/** A new sign-in: another person's files go, the same person's carry on. */
export async function signedInAs(side: Side): Promise<void> {
  const token = await (side === 'team' ? getStaffToken() : getToken());
  if (!token || token === sure[side] || isSample) return;
  since[side] = Date.now();
  try { await tokenOf(side)(); } catch { return; }   // asked again before the next file goes
  for (const j of uploads.jobs) if (SIDE[j.sender] === side && j.error === AGAIN) uploads.retry(j.id);
  uploads.wake();
}

/** One file that is no photo from the picker (a PDF, a video): sent as it is. Answers a problem in plain words, or null. */
export async function sendFile(f: Picked, o: { group: string; sender: string; args: Record<string, string>; mb: number; keep?: boolean }): Promise<string | null> {
  const i = await FileSystem.getInfoAsync(f.uri).catch(() => null), size = i?.exists ? i.size : f.size ?? 1;
  let uri = f.uri;
  if (o.keep !== false) {
    // the app's own copy: the picker's is in a cache the phone may empty. A full phone sends the picker's
    const dir = `${FileSystem.documentDirectory}uploads/`, to = `${dir}p${randomUUID()}.bin`;
    try { await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {}); await FileSystem.copyAsync({ from: f.uri, to }); uri = to; } catch { /* the picker's */ }
  }
  const id = uploads.add({ group: o.group, file: { uri, type: f.type, size, name: f.name }, name: f.name, sender: o.sender, args: o.args, keep: o.keep, shrink: false, alone: true, limit: { bytes: o.mb * 1048576 } });
  return id === null ? uploads.words.signIn : null;
}

/** Who the queue belongs to: this phone, until someone signs out. */
export function usePhone(): string | undefined {
  const [id, setId] = useState<string>();
  useEffect(() => { void who().then((w) => setId(w.phone)); }, []);
  return id;
}
/** Runs when the files of this group have arrived: read the screen again. */
export function useSaved(group: string, load: () => void): void {
  const fn = useRef(load);
  useEffect(() => { fn.current = load; });
  useEffect(() => uploads.onSaved((g) => { if (g === group) fn.current(); }), [group]);
}
