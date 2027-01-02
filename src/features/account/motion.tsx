'use client';
import { useEffect } from 'react';
import { confetti } from '@almash/kit/src/fx/confetti.ts';

/** A small celebration, once for each moment (a top-up that landed, a new tier), never with reduced motion. */
export function Celebrate({ id }: { id: string }) {
  useEffect(() => {
    try { const k = `pb_party:${id}`; if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch { return; }
    confetti({ colors: ['#ff4fa3', '#ffd23f', '#f4f3f7', '#d81b78'], count: 60, y: 0.3 });
  }, [id]);
  return null;
}
