'use client';
import { useRef, useState } from 'react';

// REQ-186: the signature is drawn with a finger, a pen or the mouse; a typed name alone is refused by the database. The drawing
// goes as a PNG in the hidden field `drawn`, in the same form post as the typed name (REQ-671: nothing is saved on leaving a
// field, so a finger on the box never loses the name).
export function SignaturePad({ label = 'Draw your signature' }: { label?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [png, setPng] = useState('');
  const at = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvas.current!, r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => { e.preventDefault(); canvas.current!.setPointerCapture(e.pointerId); last.current = at(e); };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return;
    const ctx = canvas.current!.getContext('2d')!, p = at(e);
    ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.strokeStyle = '#111111';
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last.current = p;
  };
  const up = () => { if (!last.current) return; last.current = null; setPng(canvas.current!.toDataURL('image/png')); };
  const clear = () => { const c = canvas.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); setPng(''); };
  return (
    <div className="stack">
      <span className="label" id="sigpad-label">{label}</span>
      <canvas ref={canvas} width={600} height={180} aria-labelledby="sigpad-label" role="img" data-testid="signature-pad"
        style={{ width: '100%', height: 144, border: '1px solid #888', background: '#fff', touchAction: 'none', cursor: 'crosshair' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} />
      <input type="hidden" name="drawn" value={png} />
      <span className="hint">{png ? 'Signature drawn. ' : 'Sign in the box above. '}<button type="button" onClick={clear}>Draw again</button></span>
    </div>
  );
}
