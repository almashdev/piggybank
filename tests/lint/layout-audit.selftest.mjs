// Proves the layout helper finds each kind of fault and stays quiet on a good page. Run by the smoke run when a browser is there.
import { auditLayout } from './layout-audit.mjs';
const CASES = [
  ['a good page', '<h1>Hello there</h1><p>Plain words here.</p><button style="min-height:44px">Go</button>', null],
  ['a sideways scroll', '<div style="width:900px">wide</div>', /scrolls sideways/],
  ['a word broken in the middle', '<div style="width:60px;overflow-wrap:anywhere">Subscriptions</div>', /breaks in the middle/],
  ['text on top of text', '<div style="position:relative"><p style="margin:0">First words</p><p style="margin:0;position:absolute;top:0;left:0">Other words</p></div>', /on top of/],
  ['text cut off', '<div style="width:60px;overflow:hidden;white-space:nowrap">A long line of words</div>', /cut off at the side|wider than its box/],
  ['words hidden at the side of a list that scrolls down', '<div style="width:200px;height:80px;overflow-y:auto"><p style="width:400px">These words are far too long for the narrow list they sit in</p></div>', /hidden at the side/],
  ['words on the border of a box', '<div style="border:1px solid;border-radius:12px"><p>Close to the line</p></div>', /touches the border/],
  ['a field that sticks out of its card', '<div style="border:1px solid;width:150px;padding:10px"><input aria-label="Code" style="width:200px;height:44px"></div>', /sticks out of/],
  ['a small button', '<button style="height:30px">Go</button>', /30 px tall/]
];
export async function selfTestLayout(page) {
  const out = [];
  await page.setViewportSize({ width: 375, height: 700 });
  for (const [what, html, want] of CASES) {
    await page.setContent(`<!doctype html><body style="font:16px sans-serif">${html}`);
    const f = await auditLayout(page);
    if (want ? !f.some((x) => want.test(x)) : f.length) out.push(`${what}: ${f.join(' | ') || 'no fault found'}`);
  }
  return out;
}
