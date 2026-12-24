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
  return 'check what you typed.';
}
