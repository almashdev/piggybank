// Counts the unlock questions (window.__prompts) and moves the app inactive and active as Face ID does on a phone.
import { AppState } from 'react-native';
const subs = new Set();
export const hasHardwareAsync = async () => true, isEnrolledAsync = async () => true;
globalThis.__appstate = (s) => { Object.defineProperty(AppState, 'currentState', { value: s, configurable: true }); subs.forEach((f) => f(s)); };
export async function authenticateAsync() {
  globalThis.__prompts = (globalThis.__prompts || 0) + 1;
  globalThis.__appstate('inactive'); await new Promise((r) => setTimeout(r, 60)); setTimeout(() => globalThis.__appstate('active'), 20);
  return { success: globalThis.__faceid !== 'no' };
}
AppState.addEventListener = (t, f) => { if (t === 'change') subs.add(f); return { remove() { subs.delete(f); } }; };
