'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { play } from '@almash/kit/fx';
import { jarCookies, jarRound, jarVerdict } from '@almash/kit/games/play';
import type { GameProps } from '@almash/kit/games/theme';
import { PIG } from '@/components/pig';

/** The prize game's own look: a glass pig full of cookies. Guess how many; they are then counted, one by one. The prize was drawn by
 *  the database before the game opened, so a wrong guess wins the same. With reduced motion the count shows at once. */
export default function PigJar({ prize, reduced, onReveal }: GameProps) {
  const round = useMemo(() => jarRound(Math.random), []), coins = useMemo(() => jarCookies(round.count, Math.random), [round.count]);
  const [guess, setGuess] = useState<number | null>(null), [shown, setShown] = useState(0), timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const pick = (g: number) => {
    if (guess !== null) return;
    setGuess(g);
    const later = (ms: number, f: () => void) => timers.current.push(setTimeout(f, ms));
    if (reduced) { setShown(round.count); later(1800, onReveal); return; }
    const step = Math.max(1, Math.ceil(round.count / 26));
    let at = 450;
    for (let n = step; ; n += step, at += 55) { const v = Math.min(n, round.count); later(at, () => { setShown(v); play('tick'); }); if (v >= round.count) break; }
    later(at + 1300, onReveal);
  };
  const done = guess !== null && shown >= round.count, v = guess === null ? null : jarVerdict(guess, round.count);
  return (
    <div className="pbg-stage">
      <div className={`pj${guess !== null ? ' is-counting' : ''}`} aria-hidden="true">
        <svg viewBox="0 0 200 200"><defs><clipPath id="pj-in"><path d={PIG.head} /></clipPath></defs>
          <path className="pj-glass" d={PIG.ears} /><path className="pj-glass" d={PIG.head} />
          <g clipPath="url(#pj-in)">{coins.map((c, i) => <g key={i} className={guess !== null && i < shown ? 'pj-c is-on' : 'pj-c'} transform={`translate(${30 + c.x * 1.4} ${174 - c.y * 1.18})`}><circle r="8.6" /><path d="M-3 -3h.01M3.4 -1h.01M-1 3.6h.01" transform={`rotate(${c.turn})`} /></g>)}</g>
          <path className="pj-line" d={PIG.snout} /><ellipse className="pj-line" cx="88" cy="129" rx="5" ry="9" /><ellipse className="pj-line" cx="112" cy="129" rx="5" ry="9" /><circle className="pj-eye" cx="66" cy="93" r="6" /><circle className="pj-eye" cx="134" cy="93" r="6" />
          <path className="pj-shine" d="M42 92 C46 72 62 56 82 50" /><path className="pj-slot" d={PIG.slot} />
        </svg>
        {guess !== null && <b data-testid="jar-count">{shown}</b>}
      </div>
      <p className="pbg-live" aria-live="polite">{done ? <>{v === 'spot' ? 'Spot on! ' : v === 'close' ? 'So close! ' : 'Not quite, but '}there were {round.count} cookies. You win <b>{prize.label}</b></> : guess !== null ? 'Counting the cookies' : 'How many cookies are in the pig? Every guess wins a prize.'}</p>
      <div className="pj-pick">{round.choices.map((g, i) => <button key={g} type="button" className={`btn btn--primary${guess === g ? ' is-pick' : ''}`} onClick={() => pick(g)} disabled={guess !== null} data-testid={i === 0 ? 'game-action' : `game-guess-${i + 1}`}>{g}</button>)}</div>
    </div>
  );
}
