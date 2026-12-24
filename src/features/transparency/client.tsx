'use client';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { ActionForm, type FormState } from '@/components/client';

/** Publishes a month of the balance statement. A route takes it, not a server action: a PDF is larger than an action may be. */
export function AttestationForm({ children }: { children: ReactNode }) {
  const router = useRouter();
  const save = async (_: FormState, fd: FormData): Promise<FormState> => {
    try {
      const r = await fetch('/admin/transparency/save', { method: 'POST', body: fd });
      const j = (await r.json().catch(() => ({ error: 'The upload did not finish. Try again.' }))) as { ok?: string; error?: string };
      if (j.ok) router.refresh();
      return j.ok ? { ok: j.ok } : { error: j.error ?? 'The upload did not finish. Try again.' };
    } catch { return { error: 'The upload did not finish. Check your connection and try again.' }; }
  };
  return <ActionForm action={save} submit="Publish">{children}</ActionForm>;
}
