import { useEffect } from 'react';
import { useNav } from '../../nav';
import { onTap, takeTap, tapTarget } from '../../pushTap';

/** Opens the page of a tapped team phone alert over the Today tab. Draws nothing. */
export function TapOpen() {
  const { push } = useNav();
  useEffect(() => {
    const run = () => { const u = takeTap(); const r = u ? tapTarget(u) : null; if (r) push(r.name, r.params); };
    run();
    return onTap(run);
  }, [push]);
  return null;
}
