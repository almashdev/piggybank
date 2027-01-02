// auditLayout(page): opens nothing, changes nothing; reads the page that is on the screen and returns a list of faults.
// An empty list means: no sideways scroll, no box narrower than its longest word, no text cut off or on top of other
// text, and (at 600 px or less) every button and field at least 44 px tall. Used by the smoke run and by any builder:
// It also reports buttons and fields that stick out of their card, words hidden at the side of a list that scrolls, and words that touch the border of their box.
//   import { auditLayout } from './layout-audit.mjs';  const faults = await auditLayout(page);
// Options: { ignore: 'css selector of parts to skip', minTouch: 44, phone: 600 }.
export async function auditLayout(page, opts = {}) {
  await page.evaluate(() => document.fonts?.ready);
  return page.evaluate(({ ignore, minTouch, phone }) => {
    const faults = [];
    const vw = document.documentElement.clientWidth;
    const name = (e) => {
      const c = typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
      return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${c}`;
    };
    const cut = (s) => s.replace(/\s+/g, ' ').trim().slice(0, 40);
    const skip = (e) => Boolean(ignore && e.closest(ignore)) || Boolean(e.closest('svg, script, style, noscript, template, option, [data-layout-ok]'));
    const shown = (e) => {
      if (typeof e.checkVisibility === 'function' && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
      const r = e.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false;   // screen reader only text
      for (let p = e.parentElement; p; p = p.parentElement) { const b = p.getBoundingClientRect(); if (b.width <= 1 && b.height <= 1 && getComputedStyle(p).overflowX !== 'visible') return false; }   // or inside such a box
      const s = getComputedStyle(e);
      return s.clipPath === 'none' || !/inset\(50%/.test(s.clipPath);
    };
    // the nearest box that hides or scrolls what does not fit, one axis at a time
    const box = (e, axis) => {
      for (let p = e; p && p !== document.documentElement; p = p.parentElement) {
        const o = getComputedStyle(p)[axis === 'x' ? 'overflowX' : 'overflowY'];
        if (o !== 'visible') return { el: p, scrolls: o === 'auto' || o === 'scroll' };
      }
      return null;
    };
    const layer = (e) => { for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.position === 'fixed' || s.position === 'sticky') return p; } return null; };

    // 1. sideways scroll
    const over = document.documentElement.scrollWidth - vw;
    if (over > 1) {
      const wide = [...document.querySelectorAll('body *')].filter((e) => shown(e) && e.getBoundingClientRect().right > vw + 1 && !box(e.parentElement, 'x'));
      faults.push(`the page scrolls sideways by ${over} px (${wide.slice(0, 3).map(name).join(', ') || 'unknown'})`);
    }

    // 2. every run of text, with the lines it really paints
    const runs = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const text = n.nodeValue ?? ''; const el = n.parentElement;
      if (!el || !text.trim() || skip(el) || !shown(el)) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
      if (!rects.length) continue;
      const style = getComputedStyle(el);
      const say = `"${cut(text)}" in ${name(el)}`;
      const size = parseFloat(style.fontSize) || 16;
      // broken inside a word: a word whose letters sit on two lines
      const word = /\S+/g;
      for (let m = word.exec(text); m; m = word.exec(text)) {
        if (m[0].length > 60 || m[0].length < 2) continue;   // a wallet address or a link may break
        if (/^(0x|bc1|ltc1|T[A-Za-z0-9]{33}|https?:)/.test(m[0]) || (m[0].length > 24 && /\d/.test(m[0]))) continue;
        for (const part of m[0].matchAll(/[^\-\/?&\u200b]+/g)) {
          const r = document.createRange(); r.setStart(n, m.index + part.index); r.setEnd(n, m.index + part.index + part[0].length);
          const lines = new Set([...r.getClientRects()].filter((x) => x.width > 0.5).map((x) => Math.round(x.top / (size / 2))));
          if (lines.size > 1) { faults.push(`the word "${part[0]}" breaks in the middle in ${name(el)}`); break; }
        }
      }
      // text past the edge of the screen or of the box that hides it
      const x = box(el, 'x'); const y = box(el, 'y');
      for (const r of rects) {
        if (r.right > vw + 1 || r.left < -1) { if (!x?.scrolls && !layer(el)) { faults.push(`${say} runs off the screen`); break; } }
        if (x && !x.scrolls) { const b = x.el.getBoundingClientRect(); if (r.right > b.right + 2 || r.left < b.left - 2) { faults.push(`${say} is cut off at the side by ${name(x.el)}`); break; } }
        // a list that scrolls down must not also hide words at its side; tables, code and tab rows may scroll sideways
        if (x?.scrolls && !el.closest('table, pre, nav, .tabs, .chips, [data-scroll-x]')) { const b = x.el.getBoundingClientRect(); if (r.right > b.right + 2) { faults.push(`${say} is hidden at the side of ${name(x.el)}`); break; } }
        if (y && !y.scrolls && y.el !== document.body) { const b = y.el.getBoundingClientRect(); if (r.bottom - r.height * 0.25 > b.bottom + 1 || r.top + r.height * 0.25 < b.top - 1) { faults.push(`${say} is cut off by ${name(y.el)}`); break; } }
      }
      if (style.display !== 'inline' && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && !['auto', 'scroll'].includes(style.overflowX)) faults.push(`${say} is wider than its box (${el.scrollWidth} in ${el.clientWidth} px)`);
      // words that touch the line of the box around them
      for (let p = el; p && p !== document.body; p = p.parentElement) {
        const c = getComputedStyle(p);
        if (c.display === 'inline' || parseFloat(c.borderLeftWidth) < 0.5 || parseFloat(c.borderRightWidth) < 0.5 || c.borderLeftStyle === 'none') continue;
        const b = p.getBoundingClientRect();
        if (rects.some((r) => r.left >= b.left - 1 && r.left - b.left < 4)) faults.push(`${say} touches the border of ${name(p)}`);
        break;
      }
      runs.push({ el, say, rects, fixed: layer(el), x, y });
    }

    // 3. text on top of text: two lines from different parts that share more than a sliver
    // what a list that scrolls hides is not on the page: words count only where every list around them shows them
    const scrollers = (e) => { const all = []; for (let p = e; p && p !== document.documentElement; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll/.test(`${s.overflowX} ${s.overflowY}`)) all.push(p.getBoundingClientRect()); } return all; };
    const lines = runs.flatMap((r) => { const inside = scrollers(r.el); return r.rects.map((b) => ({ r,
      l: Math.max(b.left, ...inside.map((s) => s.left)), t: Math.max(b.top + b.height * 0.18, ...inside.map((s) => s.top)),
      rt: Math.min(b.right, ...inside.map((s) => s.right)), b: Math.min(b.bottom - b.height * 0.18, ...inside.map((s) => s.bottom)) })); })
      .filter((q) => q.rt > q.l && q.b > q.t).sort((a, b) => a.t - b.t);
    const told = new Set();
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length && lines[j].t < lines[i].b; j++) {
      const a = lines[i]; const b = lines[j];
      if (a.r === b.r || a.r.fixed !== b.r.fixed) continue;   // a fixed bar is meant to pass over the page
      const wide = Math.min(a.rt, b.rt) - Math.max(a.l, b.l); const tall = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      const key = `${a.r.say}|${b.r.say}`;
      if (wide > 2 && tall > 2 && !told.has(key)) { told.add(key); faults.push(`${a.r.say} is on top of ${b.r.say}`); }
    }

    // 3b. a button or a field that sticks out of the box it sits in
    for (const e of document.querySelectorAll('button, input:not([type=hidden]), select, textarea, a.btn, img, summary.btn')) {
      if (skip(e) || !shown(e) || layer(e)) continue;
      const r = e.getBoundingClientRect();
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        const c = getComputedStyle(p);
        if (['auto', 'scroll', 'hidden', 'clip'].includes(c.overflowX)) break;
        if (parseFloat(c.borderRightWidth) < 0.5 || c.borderRightStyle === 'none') continue;
        const b = p.getBoundingClientRect();
        if (r.right > b.right + 1 || r.left < b.left - 1) faults.push(`${name(e)} "${cut(e.textContent || e.getAttribute('aria-label') || e.getAttribute('name') || '')}" sticks out of ${name(p)}`);
        break;
      }
    }

    // 4. touch size on phones: buttons, fields and links that look like buttons
    if (vw <= phone) {
      for (const e of document.querySelectorAll('button, [role=button], select, input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), textarea, a.btn, summary')) {
        if (skip(e) || !shown(e)) continue;
        const r = e.getBoundingClientRect();
        if (r.height < minTouch - 0.5) faults.push(`${name(e)} "${cut(e.textContent || e.getAttribute('aria-label') || e.getAttribute('name') || '')}" is ${Math.round(r.height)} px tall (${minTouch} needed)`);
      }
      // a tick box or a radio counts with its label
      for (const e of document.querySelectorAll('input[type=checkbox], input[type=radio]')) {
        if (skip(e)) continue;
        const l = e.closest('label') ?? (e.id ? document.querySelector(`label[for="${CSS.escape(e.id)}"]`) : null);
        if (l && shown(l) && l.getBoundingClientRect().height < minTouch - 0.5) faults.push(`the tick box "${cut(l.textContent ?? '')}" is ${Math.round(l.getBoundingClientRect().height)} px tall (${minTouch} needed)`);
      }
    }
    return [...new Set(faults)];
  }, { ignore: opts.ignore ?? '', minTouch: opts.minTouch ?? 44, phone: opts.phone ?? 600 });
}
