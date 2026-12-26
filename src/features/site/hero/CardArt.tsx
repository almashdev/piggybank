import { PigRelief } from '@/components/pig';

/** The front of the card, drawn: no number, because the real one has none. The tier sets the material (public.css, .pc--<tier>).
 *  The pig is pressed into the surface: a light edge above, a dark one below. The coin slot sits on its head. */
export function CardArt({ tier, name, serial }: { tier: string; name: string; serial?: string | null }) {
  return (
    <span className={`pc-face pc-front pc--${tier}`}>
      <span className="pc-grain" />
      <PigRelief />
      <span className="pc-slot" />
      <span className="pc-chip"><svg viewBox="0 0 44 34" aria-hidden="true" focusable="false"><path d="M0 11h15M0 23h15M29 11h15M29 23h15M15 0v34M29 0v34M15 17h14" /></svg></span>
      <svg className="pc-nfc" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 8.5a7 7 0 0 1 0 7M10 6a11 11 0 0 1 0 12M14 3.5a15 15 0 0 1 0 17" /></svg>
      <span className="pc-word">PiggyBank</span>
      <span className="pc-tier">{serial ? `${name} ${serial}` : name}</span>
      <span className="pc-glare" />
    </span>
  );
}
