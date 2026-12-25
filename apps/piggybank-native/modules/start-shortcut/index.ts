import { requireOptionalNativeModule } from 'expo';

const native = requireOptionalNativeModule<{ take: () => string | null }>('StartShortcut');
let asked = false;
/** The address of the icon shortcut that started the app, asked once: a later tap comes as an event (iPhone and iPad; Android gives it through the shortcuts library). */
export function startShortcut(): string | null {
  if (asked) return null;
  asked = true;
  return native?.take() ?? null;
}
