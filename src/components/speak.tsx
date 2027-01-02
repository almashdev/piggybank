'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { VoiceEnhancer } from '@almash/kit/dictation/enhancer';

/** "Speak instead of typing" in every long box of the account and the team portal (kit dictation), as in the phone app. The first press asks:
 *  it says where the recording goes, and nothing is recorded before the answer. No button where the browser has no microphone. */
export function Speak({ who }: { who: string }) {
  const [mic, setMic] = useState(false), ask = useRef<HTMLDialogElement>(null), box = useRef<HTMLElement | null>(null), key = `pb-voice:${who}`;
  const team = /^\/(staff|admin)(\/|$)/.test(usePathname() ?? '');
  useEffect(() => {
    const media = navigator.mediaDevices, look = () => void media?.enumerateDevices?.().then((d) => setMic(d.some((x) => x.kind === 'audioinput'))).catch(() => setMic(false));
    // the browser's own speech recognition sends the voice to the maker of the browser: our server makes the words, as the line says
    Object.assign(window, { SpeechRecognition: undefined, webkitSpeechRecognition: undefined });
    look(); media?.addEventListener?.('devicechange', look);
    return () => media?.removeEventListener?.('devicechange', look);
  }, []);
  const agreed = () => { try { return localStorage.getItem(key) === 'yes'; } catch { return false; } };
  const once = useRef(false);   // no storage: the answer holds for this page
  const start = () => {
    once.current = true;
    try { localStorage.setItem(key, 'yes'); } catch { /* no storage */ }
    ask.current?.close(); box.current?.focus();
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('[data-testid="voice-enhancer"] button')?.click());
  };
  if (!mic) return null;
  return (<>
    {/* a press keeps the box focused: some browsers would take the button away with the focus */}
    <div style={{ display: 'contents' }} onMouseDownCapture={(e) => { if ((e.target as Element).closest('[data-testid="voice-enhancer"]')) e.preventDefault(); }}
      onClickCapture={(e) => { if (once.current || agreed() || !(e.target as Element).closest('[data-testid="voice-enhancer"] button')) return; e.preventDefault(); e.stopPropagation(); const a = document.activeElement; box.current = a instanceof HTMLTextAreaElement ? a : box.current; ask.current?.showModal(); }}
      onFocusCapture={(e) => { if (e.relatedTarget instanceof HTMLTextAreaElement) box.current = e.relatedTarget; }}>
      <VoiceEnhancer endpoint={`/api/voice${team ? '?as=staff' : ''}`} buttonClass="btn btn--sm" />
    </div>
    <dialog ref={ask} className="speak-ask" data-voice-button aria-labelledby="speak-h">
      <h2 id="speak-h">Speak instead of typing</h2>
      <p>Your recording goes through our server to Cloudflare, whose speech service turns it into words. We do not keep the recording.</p>
      <p>Never say a card number, a code or a PIN. Read the words before you send them.</p>
      <div className="row"><button type="button" className="btn btn--primary" onClick={start}>I agree, start</button><button type="button" className="btn" onClick={() => { ask.current?.close(); box.current?.focus(); }}>Not now</button></div>
    </dialog>
  </>);
}
