// The window's size, with the phone's text size as window.__scale.
import { useEffect, useState } from 'react';
const now = () => ({ width: window.innerWidth, height: window.innerHeight, scale: window.devicePixelRatio, fontScale: globalThis.__scale || 1 });
export default function useWindowDimensions() {
  const [d, set] = useState(now);
  useEffect(() => { const f = () => set(now()); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  return d;
}
