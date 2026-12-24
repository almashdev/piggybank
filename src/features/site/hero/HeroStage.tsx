'use client';
import { useRef, useState, type ReactNode } from 'react';
import { topUp, usd } from '../figures.ts';
import { CardArt } from './CardArt';

export interface HeroTier { key: string; name: string; line: string; serial: string | null; facts: Array<[string, string]> }
const AMOUNTS = [10_000, 50_000, 100_000];
/** Up to 18 degrees either way, softer near the end of the travel (rubber banding). */
const soften = (x: number) => 18 * Math.tanh(x);

/** The home page's first screen: the words (from the server), the card and the chat. */
export function HeroStage({ tiers, feeBps, feeText, lockMin, head, cta }: { tiers: HeroTier[]; feeBps: number; feeText: string; lockMin: number; head: ReactNode; cta: ReactNode }) {
  const [run, setRun] = useState(0);
  return <div className="wrap hs"><div className="hs-head">{head}</div><HeroCard tiers={tiers} run={run} /><div className="hs-cta">{cta}</div><HeroChat feeBps={feeBps} feeText={feeText} lockMin={lockMin} run={run} again={() => setRun((r) => r + 1)} /></div>;
}
/** The home page's card and its chat. The card tilts under a pointer, turns with a drag, flips with a tap, Enter or Space, and the
 *  tier switch changes what it is made of. The chat plays a quote worked out from the live fee; an amount button plays it again.
 *  Everything is in the page from the start, so it reads the same with scripts off and with reduced motion. */
function HeroCard({ tiers, run }: { tiers: HeroTier[]; run: number }) {
  const [at, setAt] = useState(0), [back, setBack] = useState(false);
  const ref = useRef<HTMLButtonElement>(null), drag = useRef<{ x: number; y: number; far: boolean } | null>(null), swallow = useRef(false);
  const t = tiers[at] ?? tiers[0]!;
  const tilt = (rx: number, ry: number, gx = 50, gy = 30) => { const s = ref.current?.style; if (!s) return; s.setProperty('--rx', `${rx.toFixed(2)}deg`); s.setProperty('--ry', `${ry.toFixed(2)}deg`); s.setProperty('--gx', `${gx.toFixed(0)}%`); s.setProperty('--gy', `${gy.toFixed(0)}%`); };
  const rest = () => { ref.current?.classList.remove('is-held'); tilt(0, 0); };
  const pick = (n: number) => { setAt((n + tiers.length) % tiers.length); setBack(false); };
  return (
    <div className="hs-card">
      <button type="button" ref={ref} className={`pc${back ? ' is-back' : ''}`} aria-pressed={back} aria-label={`The ${t.name} card. Turn it over for its details.`} aria-describedby="hs-line"
        onClick={() => { if (swallow.current) { swallow.current = false; return; } setBack((b) => !b); }}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); pick(at + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); pick(at - 1); } }}
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, far: false }; swallow.current = false; ref.current?.classList.add('is-held'); }}
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect(), d = drag.current;
          if (d) {
            const dx = e.clientX - d.x, dy = e.clientY - d.y;
            if (!d.far && Math.hypot(dx, dy) > 8) { d.far = true; e.currentTarget.setPointerCapture(e.pointerId); }
            if (d.far) tilt(-soften(dy / b.height), soften(dx / b.width) * 1.6, 50 + dx / 4, 40 + dy / 4);
          } else if (e.pointerType === 'mouse') { const px = (e.clientX - b.left) / b.width, py = (e.clientY - b.top) / b.height; tilt((0.5 - py) * 14, (px - 0.5) * 18, px * 100, py * 100); }
        }}
        onPointerUp={() => { swallow.current = !!drag.current?.far; drag.current = null; rest(); }} onPointerCancel={() => { drag.current = null; rest(); }} onPointerLeave={() => { if (!drag.current?.far) { drag.current = null; rest(); } }}>
        <span className="pc-body">
          <CardArt tier={t.key} name={t.name} serial={t.serial} />
          {/* a coin falls into the slot when the chat says the money has arrived */}
          <span className="pc-drop" key={run} aria-hidden="true"><span className="pc-coin" /></span>
          <span className={`pc-face pc-back pc--${t.key}`} aria-hidden={!back}><span className="pc-grain" /><span className="pc-stripe" /><span className="pc-facts">{t.facts.map(([k, v]) => <span key={k}><small>{k}</small><b>{v}</b></span>)}</span></span>
        </span>
      </button>
      <fieldset className="hs-tiers" aria-label="Choose a card">
        {tiers.map((x, i) => <label key={x.key} className="hs-tier"><input type="radio" name="hero-tier" value={x.key} checked={i === at} onChange={() => pick(i)} /><span className={`hs-dot pc--${x.key}`} />{x.name}</label>)}
      </fieldset>
      <p className="hs-line" id="hs-line" aria-live="polite">{t.line}</p>
    </div>
  );
}

function HeroChat({ feeBps, feeText, lockMin, run, again }: { feeBps: number; feeText: string; lockMin: number; run: number; again: () => void }) {
  const [cents, setCents] = useState(AMOUNTS[2]!);
  const q = topUp('target', cents, feeBps);
  return (
    <section className="hc" aria-label="A top-up in the chat">
      <header className="hc-head"><span className="hc-ava"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4 3 11l5 2 2 6 3-4 5 4z" /></svg></span><span><b>PiggyBank</b><small>A top-up, as the bot shows it</small></span></header>
      <div className="hc-log" key={run} aria-live="polite">
        <p className="hc-msg hc-me">{`I want ${usd(cents)} on my card`}</p>
        <div className="hc-msg hc-bot hc-quote"><dl><dt>You send</dt><dd>{usd(q.send, true)}</dd><dt>Fee, {feeText}</dt><dd>{usd(q.fee, true)}</dd><dt>On your card</dt><dd><b>{usd(q.net, true)}</b></dd></dl><small>Rate held for {lockMin} minutes</small></div>
        <p className="hc-msg hc-me">Sent</p>
        <p className="hc-msg hc-bot hc-done"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 10.5 4 4 8-9" /></svg>{`${usd(q.net, true)} is on your card.`}</p>
      </div>
      <div className="hc-keys" role="group" aria-label="Try another amount">{AMOUNTS.map((a) => <button type="button" key={a} aria-pressed={a === cents} onClick={() => { setCents(a); again(); }}>{usd(a)}</button>)}</div>
    </section>
  );
}
