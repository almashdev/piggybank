'use client';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { MuteButton, buzz, confetti, play } from '@almash/kit/fx';
import { CoinDot } from '@/components/coin';
import { useStill } from '@/components/motion';
import { LIVES, RULES, START, fallMs, labelOf, sample, step, type Game, type Move, type Route } from './lanes.ts';
import './play.css';

const KEEP = 'pb.lanes.record', stored = (): number => { try { return Number(localStorage.getItem(KEEP)) || 0; } catch { return 0; } };   // private mode keeps none

/** A coin falls with its network on it. Send it into the lane of that network. Tap a lane, or use the arrow keys; tap the lane it is
 *  already in to drop it. With reduced motion nothing falls and there is no clock: picking a lane is the move. */
export default function RightNetwork({ routes }: { routes: Route[] }) {
  const label = (n: string) => labelOf(routes, n);
  const reduce = useCallback((s: Game, a: Move): Game => step(routes, s, a, Math.random), [routes]);
  const [s, go] = useReducer(reduce, START, (x) => ({ ...x, record: stored() })), calm = useStill(), [was] = useState(stored);
  const coin = useRef<HTMLDivElement>(null), y = useRef(0), rush = useRef(false), stage = useRef<HTMLDivElement>(null);

  useEffect(() => { if (s.phase === 'over' && s.score > was && s.score === s.record) { try { localStorage.setItem(KEEP, String(s.score)); } catch { /* private mode */ } confetti({ colors: ['#ff4fa3', '#ffd23f', '#f4f3f7'], count: 60, y: 0.5 }); } }, [s.phase]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when a game ends
  useEffect(() => { if (!s.hit) return; if (s.hit.ok) { play('coin'); buzz(8); } else { play(s.phase === 'over' ? 'lose' : 'thud'); buzz(40); } }, [s.hit?.n]); // eslint-disable-line react-hooks/exhaustive-deps -- one sound for each landing
  useEffect(() => { const f = () => { if (document.hidden) go({ t: 'pause' }); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  // a new coin starts at the top
  useEffect(() => { y.current = 0; rush.current = false; if (coin.current) coin.current.style.transform = 'translateY(0)'; }, [s.coin?.n]);
  useEffect(() => {
    if (s.phase !== 'on' || calm || !s.coin) return;
    let raf = 0, last = performance.now(); const ms = fallMs(s.saved);
    const frame = (now: number) => {
      const el = coin.current, box = stage.current; if (!el || !box) return;
      y.current = Math.min(1, y.current + (Math.min(50, now - last) / ms) * (rush.current ? 7 : 1)); last = now;
      el.style.transform = `translateY(${(y.current * (box.clientHeight - el.offsetHeight - 58)).toFixed(1)}px)`;
      if (y.current >= 1) go({ t: 'land' }); else raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame); return () => cancelAnimationFrame(raf);
  }, [s.phase, s.coin, s.saved, calm]);

  const lane = (n: number) => { if (s.phase !== 'on') return; if (calm) { go({ t: 'lane', at: n }); go({ t: 'land' }); return; } if (n === s.at) rush.current = true; else { play('tap'); go({ t: 'lane', at: n }); } };
  const keys = (e: React.KeyboardEvent) => {
    if (s.phase === 'on' && !calm && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); const n = Math.max(0, Math.min(2, s.at + (e.key === 'ArrowLeft' ? -1 : 1))); if (n !== s.at) lane(n); }
    else if (s.phase === 'on' && !calm && e.key === 'ArrowDown') { e.preventDefault(); rush.current = true; }
    else if (['1', '2', '3'].includes(e.key)) lane(Number(e.key) - 1);
    else if (e.key === 'Escape' || e.key === 'p') go({ t: s.phase === 'paused' ? 'resume' : 'pause' });
  };
  const show = s.lanes.length ? s.lanes : sample(routes).map((r) => r.network), before = s.phase === 'ready' ? sample(routes) : [], land = s.hit?.moved ? null : s.hit;
  const start = () => { play('whoosh'); go({ t: 'start' }); requestAnimationFrame(() => stage.current?.focus()); };
  return (
    <div className="rn-wrap"><div className="rn" data-testid="right-network">
      <div className="rn-bar"><span><b>{s.score}</b> points</span><span>Record <b>{Math.max(s.record, s.score)}</b></span><span className="rn-lives" role="img" aria-label={`${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left`}>{Array.from({ length: LIVES }, (_, i) => <i key={i} className={i < s.lives ? 'is-on' : undefined} />)}</span><MuteButton className="rn-mute" />
        {(s.phase === 'on' || s.phase === 'paused') && <button type="button" className="rn-pause" onClick={() => go({ t: s.phase === 'on' ? 'pause' : 'resume' })}>{s.phase === 'on' ? 'Pause' : 'Go on'}</button>}</div>
      <div className="rn-stage" ref={stage} tabIndex={-1} onKeyDown={keys}>
        {show.map((n, i) => <button key={i} type="button" className={`rn-lane${s.phase === 'on' && !calm && s.at === i ? ' is-at' : ''}`} onClick={() => lane(i)} disabled={s.phase !== 'on'} aria-label={`Lane ${i + 1}: ${label(n)}`}>
          {before[i] && <span className="rn-show" aria-hidden="true"><CoinDot symbol={before[i].symbol} /></span>}
          {land?.lane === i && !calm && <span key={`l${land.n}`} className={`rn-land${land.ok ? ' is-ok' : ' is-bad'}`} aria-hidden="true"><CoinDot symbol={land.symbol} />{land.ok && <b>+{land.gain}</b>}</span>}
          <span key={land?.lane === i ? land.n : 'x'} className={`rn-gate${land?.lane === i ? (land.ok ? ' is-ok' : ' is-bad') : ''}`}>{label(n)}</span></button>)}
        {s.coin && s.phase !== 'over' && <div className={`rn-x${calm ? ' is-calm' : ''}`} style={{ transform: `translateX(${(calm ? 1 : s.at) * 100}%)` }}><div className="rn-coin" ref={coin}><CoinDot symbol={s.coin.symbol} /><span><b>{s.coin.symbol}</b> on {label(s.coin.network)}</span></div></div>}
        {s.phase !== 'on' && <div className={`rn-over${s.phase === 'ready' ? ' is-ready' : ''}`}>
          {s.phase === 'over' ? <><b className="rn-big">{s.score}</b><p>{s.saved} {s.saved === 1 ? 'coin' : 'coins'} on the right network.</p></> : <p>{s.phase === 'paused' ? 'Paused' : 'Every coin travels on one network. Send it into the right lane.'}</p>}
          <button type="button" className="btn btn--primary" onClick={() => (s.phase === 'paused' ? go({ t: 'resume' }) : start())} data-testid="rn-start">{s.phase === 'over' ? 'Play again' : s.phase === 'paused' ? 'Go on' : 'Play'}</button></div>}
      </div>
      <p className="rn-say" role="status">{s.phase === 'ready' ? 'Tap a lane, or use the arrow keys. Tap the same lane again to drop the coin.' : s.say}</p>
    </div><div className="rn-rules"><h3>How it goes</h3><ul className="ticks">{RULES.map((r) => <li key={r}>{r}</li>)}</ul></div></div>
  );
}
