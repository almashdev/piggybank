import { emailHint } from '@almash/kit/src/forms/email-hint.ts';

/** The browser accepts "sam@gmailcom" as an email address. True when a field stops its form. */
export const isWrong = (f: { type: string; value: string; checkValidity: () => boolean }): boolean => !f.checkValidity() || (f.type === 'email' && emailHint(f.value) !== null);
/** The name of a field, for a sentence about it: the words of its label, without what the fields inside that label hold (the choices of a list, the text in a box). */
interface Bit { nodeName: string; nodeValue: string | null; childNodes: ArrayLike<Bit> }
const INSIDE = new Set(['SELECT', 'TEXTAREA', 'INPUT', 'BUTTON', 'OUTPUT', 'SMALL', 'SVG', 'svg']);
const wordsIn = (n: Bit): string => (INSIDE.has(n.nodeName) ? ' ' : n.nodeName === '#text' ? n.nodeValue ?? '' : Array.from(n.childNodes, wordsIn).join(''));
export const fieldName = (f: { name: string; labels?: ArrayLike<Bit> | null; getAttribute: (k: string) => string | null }): string => (f.labels?.[0] ? wordsIn(f.labels[0]).replace(/\s+/g, ' ').trim() : '') || f.getAttribute('aria-label') || f.name;
/** Why a field stops a form, in plain words. It reads the browser's own checks, so a form needs no second set of rules. */
export interface Checked { name: string; type: string; value: string; minLength?: number; maxLength?: number; min?: string; max?: string; validity: Pick<ValidityState, 'valueMissing' | 'typeMismatch' | 'tooShort' | 'tooLong' | 'patternMismatch' | 'rangeUnderflow' | 'rangeOverflow' | 'stepMismatch' | 'badInput'> }
export function fieldProblem(f: Checked): string {
  const v = f.validity;
  if (v.valueMissing) return f.type === 'checkbox' ? 'tick this box to go on.' : f.type === 'file' ? 'choose a file.' : f.type === 'select-one' || f.type === 'radio' ? 'choose one.' : 'fill this in.';
  if (v.typeMismatch) return f.type === 'email' ? 'type an email address, like name@example.com.' : f.type === 'url' ? 'type a full link that starts with https://.' : 'check what you typed.';
  if (v.tooShort) return `use at least ${f.minLength} characters.`;
  if (v.tooLong) return `use at most ${f.maxLength} characters.`;
  if (v.rangeUnderflow) return `use ${f.min} or more.`;
  if (v.rangeOverflow) return `use ${f.max} or less.`;
  if (v.badInput || v.stepMismatch) return 'type a number.';
  const hint = f.type === 'email' ? emailHint(f.value) : null;
  if (hint) return `${hint[0]!.toLowerCase()}${hint.slice(1)}.`;
  return 'check what you typed.';
}
