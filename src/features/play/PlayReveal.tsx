'use client';
import { useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import type { GameThemeValue } from '@almash/kit/games/theme';
import './play.css';

// The welcome prize game: after the server has drawn the prize, the visitor guesses the cookies in the glass pig and the prize
// shows. The prize is always the one the database drew; the pig is for show (PigJar.tsx, in the kit's game stage).
const Stage = dynamic(() => import('./PlayStage'), { ssr: false });
const THEME: GameThemeValue = {
  p: 'pbg', primary: 'btn btn--primary', ghost: 'btn', mark: 'PB',
  pack: { brand: 'PiggyBank', sub: 'Welcome pack', art: ['Welcome', 'Welcome', 'Welcome', 'Welcome', 'Welcome', 'Welcome', 'Welcome', 'Welcome'] },
  wheel: { slices: ['#15151d', '#ff4fa3', '#f4f3f7'], text: ['#f4f3f7', '#0b0b10', '#0b0b10'], ring: '#ff4fa3', hub: '#ffd23f' },
  plinko: { board: '#15151d', slot: '#1e1e29', mid: '#ff4fa3', hitText: '#ff4fa3', disc: '#ffd23f' },
  words: { prize: 'prize', off: 'off' }
};
const OWN = { jar: () => import('./PigJar') };
const COLOURS = ['#ff4fa3', '#ffd23f', '#f4f3f7', '#d81b78'];

export function PlayReveal({ prize, children }: { prize: string; children: ReactNode }) {
  const [done, setDone] = useState(false);
  const reduced = typeof window !== 'undefined' && (window.matchMedia('(prefers-reduced-motion: reduce)').matches || ['reduced', 'off'].includes(document.documentElement.dataset.motion ?? ''));
  const word = { key: 'prize', short: prize, label: prize };
  return (
    <div className="stack" data-testid="play-reveal">
      {!done && <Stage kind="jar" own={OWN} theme={THEME} colours={COLOURS} prize={word} prizes={[word]} reduced={reduced} onReveal={() => setDone(true)} />}
      {done && children}
    </div>
  );
}
