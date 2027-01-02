// The public pages' calls (server: src/server/mobile-public.ts in the site). Pure: the client comes in, so it runs under node --test.
import type { Answer } from '@almash/kit/native-app/api-core';
import type { CallBlock, PageOut, Shell } from './blocks';

export interface Client { get: <T>(path: string) => Promise<Answer<T>>; post: <T>(path: string, body?: unknown) => Promise<Answer<T>> }
export interface SearchHit { path: string; title: string; snippet: string; kind: string }
export interface CoinHit { name: string; symbol: string; path: string }
export interface ChatMsg { id: number; at: string; sender: 'visitor' | 'staff' | 'ai' | 'system'; body: string }

/** `kept`: the client whose pages open again without a signal. */
export function createPublicApi(c: Client, kept: Client = c) {
  return {
    page: (path: string) => kept.get<PageOut>(path === '/' ? '/page' : `/page${path}`),
    shell: () => kept.get<Shell>('/public/shell'),
    search: (q: string) => c.get<{ q: string; hits: SearchHit[]; limited: boolean }>(`/public/search?q=${encodeURIComponent(q)}`),
    coins: (q: string) => c.get<{ items: CoinHit[] }>(`/public/coins?q=${encodeURIComponent(q)}`),
    statusUpdates: (email: string) => c.post<{ message: string }>('/public/status-updates', { email }),
    key: () => c.post<{ key: string }>('/public/key', {}),
    lead: (b: { form: string; email: string; name?: string; message?: string; consent_marketing: boolean; path: string; vid: string | null }) => c.post<{ message: string }>('/public/lead', b),
    typed: (b: Record<string, unknown>) => c.post<Record<string, never>>('/public/typed', b),
    apply: (b: { slug: string; name: string; email: string; telegram?: string; link?: string; note: string }) => c.post<{ message: string }>('/public/apply', b),
    /** booked: the words say where the email is. Not booked: why, with the times that are still available */
    callBook: (b: { at: string; tz: string; name: string; email: string; message: string; consent_marketing: boolean; vid: string | null }) => c.post<{ message: string; booked?: boolean; slots?: string[] }>('/public/call', b),
    callChange: (b: { token: string; at?: string; cancel?: boolean }) => c.post<{ message: string; refused?: boolean; call?: CallBlock }>('/public/call/change', b),
    play: (b: { email: string; consent_marketing: boolean; vid: string | null }) => c.post<{ again: boolean; prize: string; code: string; message: string }>('/public/play', b),
    telegram: (from: string, vid: string | null) => c.post<{ url: string | null }>('/public/telegram', { from, vid }),
    track: (kind: string, path: string, vid: string | null, declined: boolean) => c.post<Record<string, never>>('/public/track', { kind, path, vid, declined }),
    unsubscribe: (e: string, t: string) => c.post<{ ok: boolean }>('/public/unsubscribe', { e, t }),
    chatRead: (key: string, after: number) => c.post<{ status: string; contact?: boolean; messages: ChatMsg[] }>('/public/chat/read', { key, after }),
    /** where the answer may go when the person has left: both optional */
    chatContact: (key: string, email: string, telegram: string) => c.post<{ status: string; contact?: boolean; messages: ChatMsg[] }>('/public/chat/contact', { key, email, telegram }),
    chatSend: (key: string, body: string, path: string) => c.post<{ status: string; messages: ChatMsg[] }>('/public/chat/send', { key, body, path })
  };
}
export type PublicApi = ReturnType<typeof createPublicApi>;
