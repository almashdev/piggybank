import { useEffect } from 'react';

// How many sheets are open. React passes a touch inside a sheet on to the page that opened it, so without this a drag down in a
// sheet also pulled the page behind it. The same as the shared kit's native-app/rn/hold.ts (0.52.1); use that one after the bump.
let open = 0;
export function usePullHold(on: boolean): void {
  useEffect(() => { if (!on) return; open++; return () => { open--; }; }, [on]);
}
export const pullHeld = (): boolean => open > 0;
