import { siteBase, staffHttp as c } from '../../session';

// The team's own calls that have no door name (src/server/mobile-staff.ts): the agreement text, replies that also send
// the Telegram message or the email, the academy, private files and social post media. Same staff token as the door.
export { siteBase };

/** A bug report of the team; the second line comes with one report, not with the list. */
export type Bug = { id: string; number: string; status: 'new' | 'triaged' | 'fixed' | 'wont_fix'; severity: 'blocks_work' | 'annoying' | 'cosmetic'; page_path: string; happened: string; created_at: string; fixed_in: string | null; screenshot_count: number; reporter: { id: string; name: string } | null;
  expected?: string | null; steps?: string | null; context?: Record<string, unknown>; client_logs?: Array<{ at: string; kind: string; msg: string; status?: number }>; admin_notes?: string | null };
export type Passkey = { id: string; name: string; created_at: string; last_used_at: string | null };
export type Clause = { id: string; title: string; body: string };
/** photo: one a cardholder sent to support; more: another file of a social post; sent: a photo or PDF sent to the bot; townhall and interview: the entry for a calendar. */
export type StaffFile = 'evidence' | 'social' | 'photo' | 'sent' | 'more' | 'townhall' | 'interview';
export const staffApi = {
  clauses: () => c.get<{ clauses: Clause[] }>('/staff/agreement/clauses'),
  /** inbox_reply sends the Telegram message at once; cardholder_reply emails the person. Any other write goes through door.do. */
  act: (name: 'inbox_reply' | 'cardholder_reply', p: Record<string, unknown>) => c.post<unknown>('/staff/act', { name, p }),
  /** An email to a lead, in the brand's own look; the server makes it. */
  leadEmail: (p: { id: string; subject: string; body: string }) => c.post<unknown>('/staff/lead-email', p),
  /** Move (Toronto time) or cancel a call about the licence; the guest is told by email. */
  call: (p: Record<string, unknown>) => c.post<{ say: string }>('/staff/call', p),
  guides: () => c.get<Guide[]>('/staff/learn/guides'),
  home: () => c.get<Home>('/staff/learn/home'),
  gate: () => c.get<{ gate: boolean; blocked: boolean }>('/staff/learn/gate'),
  section: (slug: string) => c.post<Study>('/staff/learn/section', { slug }),
  attempt: (slug: string, answers: number[]) => c.post<{ correct: number; total: number; score_bps: number; passed: boolean }>('/staff/learn/attempt', { slug, answers }),
  seen: (lesson: string) => c.post<{ ok: boolean }>('/staff/learn/seen', { lesson }),
  file: (kind: StaffFile, id: string) => c.post<{ type: string; name: string; base64: string }>('/staff/file', { kind, id }),
  bugReports: () => c.post<{ reports: Bug[] }>('/staff/bug-reports', {}),
  bugReport: (id: string) => c.post<Bug>('/staff/bug-reports', { id }),
  bugSave: (p: { id: string; status: string; note: string; fixed_in: string }) => c.post<unknown>('/staff/bug-reports/save', p),
  bugPicture: (id: string, n: number) => c.post<{ type: string; base64: string }>('/staff/file', { kind: 'bug', id, n }),
  passkeys: () => c.post<{ keys: Passkey[]; fresh: boolean }>('/staff/passkeys', {}),
  passkeyRemove: (id: string) => c.post<unknown>('/staff/passkeys/remove', { id }),
  /** One email of a campaign to the person who asks; the answer says where it went. */
  campaignTest: (id: string) => c.post<{ say: string }>('/staff/growth/campaign-test', { id }),
  mediaRemove: (id: string) => c.post<{ done: string }>('/staff/social/media', { id, remove: true }),
  /** Another file of a post, by its own id. */
  mediaDrop: (id: string) => c.post<{ done: string }>('/staff/social/media', { id, more: '1', remove: true })
};

export type Guide = { portal: string; title: string; blurb: string; sections: Array<{ slug: string; kind: string; title: string; blurb: string; html: string }> };
export type Visual =
  | { kind: 'flow'; heading: string; alt: string; steps: Array<{ icon: string; label: string }> }
  | { kind: 'dodont'; heading: string; alt: string; pairs: Array<{ do: string; dont: string }> }
  | { kind: 'icons'; heading: string; alt: string; items: Array<{ icon: string; text: string }> }
  | { kind: 'pic'; heading: string; alt: string; src: string; w: number; h: number; pins?: Array<{ n: number; x: number; y: number; label: string }>; text?: string };
export type Scene = { caption: string; say?: string; points?: string[]; image?: { src: string; alt: string }; visual?: Visual };
export type Home = { pass_bps: number; gate: boolean; admin: boolean; role: string; paths: Array<{ code: string; title: string; blurb: string; mine: boolean; sections: Array<{ slug: string; title: string; blurb: string; status: 'passed' | 'open' | 'locked'; best_bps: number | null; lessons: number; questions: number }> }> };
export type Study = { slug: string; title: string; blurb: string; status: 'passed' | 'open' | 'locked'; pass_bps: number;
  lessons: Array<{ id: string; title: string; scenes: Scene[]; seen: boolean }>; questions: Array<{ id: string; prompt: string; options: string[] }>;
  last: { score_bps: number; passed: boolean; at: string; correct: number; total: number; results: Array<{ id: string; right: boolean; explain: string }> } | null };
