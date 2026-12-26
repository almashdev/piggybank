import type { VoiceField } from '@almash/kit/src/dictation/spoken.ts';

// The fields of a staff or Admin form that "Fill by voice" may fill. A secret, a code, a link or a wallet address is typed or
// pasted: one wrong letter would send money or a person to the wrong place.
type Def = { label: string; kind?: string; options?: ReadonlyArray<readonly [string, string]> };
const TYPED = /\b(password|pin|codes?|secret|key|token|address|wallet|hash|number|link|slug)\b/i;
const KIND: Record<string, string> = { text: 'text', long: 'long', number: 'number', decimal: 'number', digits: 'number', date: 'date', select: 'select', email: 'email' };
export const spoken = <F extends Def>(fields: readonly F[], id: (f: F) => string): VoiceField[] => fields.flatMap((f) => {
  const kind = KIND[f.kind ?? 'text'];
  return kind && !TYPED.test(f.label) ? [{ id: id(f), label: f.label, kind, options: f.options?.filter(([v]) => v !== '').map(([value, label]) => ({ value, label })) }] : [];
});
