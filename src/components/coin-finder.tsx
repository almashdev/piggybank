'use client';
import { useEffect, useId, useRef, useState } from 'react';

/** Finds one of the thousands of coins by name or symbol as you type (GET /api/search/coins). Without scripts it is a form to the search page. */
export function CoinFinder() {
  const id = useId(), [q, setQ] = useState(''), [hits, setHits] = useState<Array<{ name: string; symbol: string; path: string }> | null>(null), seq = useRef(0), wait = useRef(0);
  useEffect(() => () => window.clearTimeout(wait.current), []);
  const type = (v: string) => {
    setQ(v); window.clearTimeout(wait.current);
    const t = v.trim(), n = ++seq.current; if (!t) { setHits(null); return; }
    wait.current = window.setTimeout(() => { void fetch(`/api/search/coins?q=${encodeURIComponent(t)}`).then((r) => r.json()).then((x) => { if (n === seq.current) setHits(x.items); }).catch(() => undefined); }, 120);
  };
  return (
    <form className="fbox field" action="/search" method="get" role="search"><label className="label" htmlFor={id}>Coin name or symbol</label>
      <input className="input" id={id} name="q" type="search" autoComplete="off" enterKeyHint="search" placeholder="Bitcoin, SOL, USDT" value={q} onChange={(e) => type(e.target.value)} />
      {hits && <ul className="cfind" aria-label="Coins found">{hits.map((h) => <li key={h.path}><a href={h.path}><b>{h.name}</b><span>{h.symbol}</span></a></li>)}</ul>}
      <p className="hint" role="status">{hits?.length === 0 ? 'No coin by that name. Check the spelling, or ask in the bot.' : ''}</p>
    </form>
  );
}
