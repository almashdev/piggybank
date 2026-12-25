import { useEffect } from 'react';

// How many sheets are open. React passes a touch inside a sheet on to the page that opened it, so without this a drag down in a
// sheet also pulled the page behind it. The shared kit has the same file, but does not export it.
let open = 0;
export function usePullHold(on: boolean): void {
  useEffect(() => { if (!on) return; open++; return () => { open--; }; }, [on]);
}
export const pullHeld = (): boolean => open > 0;
