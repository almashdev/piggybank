import Constants from 'expo-constants';
import { createClient } from '@almash/kit/native-app/api-core';
import { getStaffToken } from '../../session';

// The team's own calls that have no door name (src/server/mobile-staff.ts): the agreement text, replies that also send
// the Telegram message or the email, the academy, private files and social post media. Same staff token as the door.
const extra = (Constants.expoConfig?.extra ?? {}) as { apiBase?: string; build?: number };
const c = createClient(extra.apiBase ?? 'https://piggybank.cards/api/m/v1', extra.build ?? 1, 'x-pb-build', getStaffToken);
export const siteBase = (extra.apiBase ?? 'https://piggybank.cards/api/m/v1').replace(/\/api\/m\/v1$/, '');

export type Clause = { id: string; title: string; body: string };
export const staffApi = {
  clauses: () => c.get<{ clauses: Clause[] }>('/staff/agreement/clauses'),
  /** inbox_reply sends the Telegram message at once; cardholder_reply emails the person. Any other write goes through door.do. */
  act: (name: 'inbox_reply' | 'cardholder_reply', p: Record<string, unknown>) => c.post<unknown>('/staff/act', { name, p }),
  guides: () => c.get<Guide[]>('/staff/learn/guides'),
  home: () => c.get<Home>('/staff/learn/home'),
  gate: () => c.get<{ gate: boolean; blocked: boolean }>('/staff/learn/gate'),
  section: (slug: string) => c.post<Study>('/staff/learn/section', { slug }),
  attempt: (slug: string, answers: number[]) => c.post<{ correct: number; total: number; score_bps: number; passed: boolean }>('/staff/learn/attempt', { slug, answers }),
  seen: (lesson: string) => c.post<{ ok: boolean }>('/staff/learn/seen', { lesson }),
  file: (kind: 'evidence' | 'social', id: string) => c.post<{ type: string; name: string; base64: string }>('/staff/file', { kind, id }),
  media: (id: string, base64: string) => c.post<{ done: string }>('/staff/social/media', { id, base64 }),
  mediaRemove: (id: string) => c.post<{ done: string }>('/staff/social/media', { id, remove: true })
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
