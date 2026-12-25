'use client';
import { useId, useState, type ReactNode } from 'react';
import { num, pct, referralEarns, rewards, topUp, usd, type Asset, type Tier } from './figures.ts';

// The public calculators. Each shows a worked answer before any script runs, and works from the live fee and tiers it is given.
type T = Pick<Tier, 'key' | 'name' | 'rate' | 'cap_pts' | 'referral_bps' | 'month_cents'>;

function Seg<V extends string>({ legend, value, options, onPick }: { legend: string; value: V; options: ReadonlyArray<readonly [V, string]>; onPick: (v: V) => void }) {
  const id = useId();
  return <fieldset className="seg"><legend>{legend}</legend><div className="seg-row">{options.map(([v, label]) => <label key={v}><input type="radio" name={id} checked={v === value} onChange={() => onPick(v)} /><span>{label}</span></label>)}</div></fieldset>;
}
function Range({ label, value, min, max, step, show, onChange }: { label: string; value: number; min: number; max: number; step: number; show: (n: number) => string; onChange: (n: number) => void }) {
  const id = useId();
  return <div className="rng"><label htmlFor={id}>{label}<output htmlFor={id}>{show(value)}</output></label><input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={show(value)} style={{ '--at': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={(e) => onChange(Number(e.target.value))} /></div>;
}

export function TopUpCalc({ feeBps, lockMin, assets, cta }: { feeBps: number; lockMin: number; assets: Asset[]; cta?: ReactNode }) {
  const [mode, setMode] = useState<'target' | 'send'>('target'), [text, setText] = useState('1000'), id = useId();
  const symbols = [...new Set(assets.map((a) => a.symbol))], [coin, setCoin] = useState(symbols[0] ?? '');
  const n = Number(text.replace(/[,$\s]/g, '')), good = Number.isFinite(n) && n > 0 && n <= 1_000_000, q = topUp(mode, Math.round((good ? n : 0) * 100), feeBps), routes = assets.filter((a) => a.symbol === coin);
  return (
    <div className="calc" id="calculator">
      <div className="calc-in">
        <Seg legend="What do you know?" value={mode} options={[['target', 'What I want on the card'], ['send', 'What I am sending']]} onPick={setMode} />
        <div className="field"><label className="label" htmlFor={id}>{mode === 'target' ? 'On the card, in US dollars' : 'Crypto I send, in US dollars'}</label>
          <div className="calc-amt"><span aria-hidden="true">$</span><input className="input" id={id} inputMode="decimal" autoComplete="off" value={text} maxLength={12} aria-invalid={!good} aria-describedby={good ? undefined : `${id}-e`} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} /></div>
          {!good && <p className="field-err" id={`${id}-e`}>Type an amount from $1 to $1,000,000.</p>}</div>
        <div className="calc-quick" role="group" aria-label="Quick amounts">{[100, 250, 1000, 5000].map((a) => <button type="button" key={a} aria-pressed={n === a} onClick={() => setText(String(a))}>{usd(a * 100)}</button>)}</div>
        {symbols.length > 0 && <div className="field"><label className="label" htmlFor={`${id}-c`}>Coin</label><select className="input" id={`${id}-c`} value={coin} onChange={(e) => setCoin(e.target.value)}>{symbols.map((s) => <option key={s}>{s}</option>)}</select></div>}
      </div>
      <div className="calc-out" aria-live="polite">
        <p className="calc-big"><small>{mode === 'target' ? 'You send crypto worth' : 'Lands on your card'}</small><b>{usd(mode === 'target' ? q.send : q.net, true)}</b></p>
        <dl><dt>You send</dt><dd>{usd(q.send, true)}</dd><dt>Our fee, {pct(feeBps)}</dt><dd>{usd(q.fee, true)}</dd><dt>On the card</dt><dd>{usd(q.net, true)}</dd></dl>
        {routes.length > 0 && <ul className="calc-routes">{routes.map((r) => <li key={r.network}><b>{r.label}</b><span>{r.eta}, from {r.min} {r.symbol}</span></li>)}</ul>}
        <p className="hint">Your wallet adds its own network fee. The rate is held for {lockMin} minutes once the bot gives you a quote.</p>
        {cta}
      </div>
    </div>
  );
}

export function RewardsCalc({ tiers, pointCents, feeBps }: { tiers: T[]; pointCents: number; feeBps: number }) {
  const [key, setKey] = useState(tiers[0]?.key ?? ''), [spend, setSpend] = useState(1000), t = tiers.find((x) => x.key === key) ?? tiers[0]!;
  const max = Math.min(t.month_cents / 100, 25_000), s = Math.min(spend, max), r = rewards(s * 100, t, pointCents, feeBps), net = r.fee - r.value;
  return (
    <div className="calc" id="calculator">
      <div className="calc-in">
        <Seg legend="Your tier" value={t.key} options={tiers.map((x) => [x.key, x.name] as const)} onPick={setKey} />
        <Range label="Card spending a month" value={s} min={100} max={max} step={100} show={(n) => usd(n * 100)} onChange={setSpend} />
        <p className="hint">{t.name} earns {num(t.rate)} {t.rate === 1 ? 'point' : 'points'} for each dollar{t.cap_pts === null ? ', with no monthly cap' : `, up to ${num(t.cap_pts)} a month`}.{r.capped ? ' You have reached the cap at this amount.' : ''}</p>
      </div>
      <div className="calc-out" aria-live="polite">
        <p className="calc-big"><small>Points a month</small><b>{num(r.points)}</b></p>
        <dl><dt>Worth on your card</dt><dd>{usd(r.value, true)} a month</dd><dt>In a year</dt><dd>{usd(r.value * 12, true)}</dd><dt>Topping up {usd(s * 100)} costs</dt><dd>{usd(r.fee, true)}</dd><dt>{net >= 0 ? 'Cost after points' : 'Ahead after points'}</dt><dd><b>{usd(Math.abs(net), true)} a month</b></dd></dl>
        <p className="hint">The top-up fee is in the sum on purpose, so you see what the card costs you in full.</p>
      </div>
    </div>
  );
}

export function ReferCalc({ tiers }: { tiers: T[] }) {
  const [key, setKey] = useState(tiers[0]?.key ?? ''), [friends, setFriends] = useState(5), [spend, setSpend] = useState(500), t = tiers.find((x) => x.key === key) ?? tiers[0]!;
  const month = referralEarns(friends, spend * 100, t.referral_bps);
  return (
    <div className="calc" id="calculator">
      <div className="calc-in">
        <Seg legend="Your tier" value={t.key} options={tiers.map((x) => [x.key, x.name] as const)} onPick={setKey} />
        <Range label="Friends who use the card" value={friends} min={1} max={50} step={1} show={String} onChange={setFriends} />
        <Range label="What each one spends a month" value={spend} min={100} max={10_000} step={100} show={(n) => usd(n * 100)} onChange={setSpend} />
      </div>
      <div className="calc-out" aria-live="polite">
        <p className="calc-big"><small>You earn a month</small><b>{usd(month, true)}</b></p>
        <dl><dt>Your share</dt><dd>{pct(t.referral_bps)}</dd><dt>They spend together</dt><dd>{usd(friends * spend * 100)}</dd><dt>In a year</dt><dd>{usd(month * 12, true)}</dd></dl>
        <p className="hint">An example from the numbers you set. What you earn depends on what your friends spend.</p>
      </div>
    </div>
  );
}
