import { PIG } from './pig-paths.ts';
export { PIG };

/** The flat mark: the face in one colour with the details cut out. */
export function PigMark({ size = 28, face = 'var(--pink)', cut = 'var(--ink)', coin = 'var(--coin)' }: { size?: number; face?: string; cut?: string; coin?: string }) {
  return (
    <svg viewBox="0 0 200 200" width={size} height={size} aria-hidden="true" focusable="false">
      <path d={PIG.ears} fill={face} /><path d={PIG.head} fill={face} />
      <path d={PIG.snout} fill="none" stroke={cut} strokeWidth="9" /><ellipse cx="88" cy="129" rx="5.5" ry="10" fill={cut} /><ellipse cx="112" cy="129" rx="5.5" ry="10" fill={cut} />
      <circle cx="66" cy="93" r="7.5" fill={cut} /><circle cx="134" cy="93" r="7.5" fill={cut} />
      <path d={PIG.slot} stroke={coin} strokeWidth="11" strokeLinecap="round" />
    </svg>
  );
}
/** The pig pressed into a card: a light edge above, a dark one below. The card's own style places and colours it (.pc-pig). */
export function PigRelief() {
  const lines = <><path d={PIG.ears} /><path d={PIG.head} /><path d={PIG.snout} /><ellipse cx="88" cy="129" rx="5" ry="9" /><ellipse cx="112" cy="129" rx="5" ry="9" /><circle cx="66" cy="93" r="6" /><circle cx="134" cy="93" r="6" /></>;
  return (
    <svg className="pc-pig" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <g className="pc-pig__dark" transform="translate(1.6 1.9)">{lines}</g><g className="pc-pig__light" transform="translate(-1.1 -1.3)">{lines}</g><g className="pc-pig__line">{lines}</g>
    </svg>
  );
}
