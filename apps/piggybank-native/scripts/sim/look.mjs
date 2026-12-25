#!/usr/bin/env node
// The real app on one Simulator, signed in as each made-up person: every tab pressed with a finger, the main pages opened, a
// picture of each and a video per person (.github/workflows/apps-native-look.yml). stack.mjs must be up on this Mac:
//   node look.mjs --kind duo|iphone|ipad --app <App.app> --people http://127.0.0.1:3133 --out <folder> [--only cardholder,admin]
// `by-hand` is one more person: a tester who types and signs in, as a cardholder with the emailed link and as the team with a
// password and a code. The run fails when the app stopped, a page shows an error, a press found nothing or a picture is
// missing; result.json says which. What it could not press it still opens by its link, so one fault never costs the other pictures.
import { start, sleep, why, KINDS } from './device.mjs';
import { drag, spot, tabSpot, trouble } from './screen.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const kind = arg('kind'), app = arg('app'), out = arg('out'), from = arg('people'), only = (arg('only') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
if (!KINDS.includes(kind) || !app || !out || !from) { console.error('usage: see the top of this file'); process.exit(2); }
const ask = async (path) => { const r = await fetch(`${from}${path}`); if (!r.ok) throw new Error(`the demo stack said ${r.status} to ${path}`); return r.json(); };
const people = await ask('/people'), names = [...Object.keys(people), 'by-hand'], who = names.filter((n) => !only.length || only.includes(n));
if (only.some((n) => !names.includes(n))) { console.error(`--only knows: ${names.join(', ')}`); process.exit(2); }
const d = await start({ kind, app, out });

// The reader of the screen can fail on a busy Mac. Each person starts with a new try; after three it is given up for that person: the
// pages open by their links, and on the iPhone Duo the tabs are pressed by their place (tabSpot), which needs no reader.
let blind = false;
const eyes = async () => { for (let i = 0; i < 3; i++) { try { d.tree(); blind = false; return; } catch (e) { if (i === 2) { if (kind === 'duo') d.note(`the screen could not be read: ${why(e)}`); else d.fault(`the screen could not be read, so nothing is pressed: ${why(e)}`); } else await sleep(10_000); } } blind = true; };
const read = () => { try { return d.tree(); } catch (e) { blind = true; const said = `the screen could no longer be read: ${why(e)}`; if (kind === 'duo') d.note(said); else d.fault(`${said}. The tabs after this were not pressed`); return null; } };
/** A picture, and a fault when the page shows an error. */
async function look(name) { await d.picture(name); const t = blind ? null : trouble(read() ?? []); if (t) d.fault(`${name} shows "${t}"`); }
/** Presses what has this name. It waits for it: a page may still be loading. */
async function press(want, how = {}, ms = 2500) {
  for (let i = 0; i < 6; i++) {
    const tree = blind ? null : read(); if (!tree) return;
    const later = spot(tree, 'Not Now');   // the phone asks to save a password
    if (later) { d.tapAt(later.x, later.y); await sleep(1500); continue; }
    const at = spot(tree, want, how);
    if (at) { d.tapAt(at.x, at.y); await sleep(ms); return; }
    await sleep(1500);
  }
  throw new Error(`nothing on the screen is called "${want}"`);
}
const scroll = async () => { if (blind && kind === 'duo') { d.swipe(200, 470, 200, 200); await sleep(1500); return; } const tree = blind ? null : read(); if (tree) { d.swipe(...drag(tree)); await sleep(1500); } };
const write = async (field, text) => { await press(field, { field: true }, 1200); if (blind) return; d.type(text); await sleep(800); };
const slug = (s) => s.toLowerCase().replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'one').replace(/partners\/.*/, 'partner-page').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function tabs(n, list) {
  let last = '';
  for (const [i, t] of list.entries()) await d.step(`${n}: the tab ${t}`, async () => {
    const name = `${n}-tab-${slug(t)}`, place = blind && kind === 'duo' ? tabSpot(n.includes('-open'), i, list.length) : null;
    if (place) { d.tapAt(place.x, place.y); await sleep(3500); } else await press(t, { tab: true });
    await look(name);
    // pressed without a reader: the picture is the proof that the press did something
    if (place) { const p = d.print(name); if (p === last) throw new Error('the press changed nothing'); last = p; }
  });
}
/** One person: signs in, presses every tab, moves the first page with a finger, changes portal, then opens the main pages. */
async function tour(w, shape) {
  const p = people[w], n = `${w}-${shape}`;
  await ask(`/person?who=${w}`); await d.launch(); await eyes(); if (p.first) await d.open(p.first);
  await look(`${n}-start`);
  if (w === 'visitor') await d.step(`${n}: the cookie question`, () => press('Decline'));
  if (p.tabs.length) await d.step(`${n}: a finger moves the page`, async () => { await scroll(); await look(`${n}-scrolled`); });
  await tabs(n, p.tabs);
  if (p.portal) await d.step(`${n}: the portal ${p.portal.to}`, async () => { if (blind) await d.open(p.portal.link, 4000); else { await press(`${p.portal.from}`, { }, 1500); await look(`${n}-portals`); await press(p.portal.to); } await tabs(`${n}-${slug(p.portal.to)}`, p.portal.tabs); });
  for (const path of p.pages) await d.step(`${n}: ${slug(path)}`, async () => { await d.open(path, 4500); await look(`${n}-${slug(path)}`); });
}
/** A tester with an empty phone: the cookie question, the cardholder's sign-in, then the team's. */
async function byHand(shape) {
  await ask('/person?who=visitor'); await d.launch(); await eyes();
  if (blind) { d.note(`by-hand-${shape}: not done, typing needs a reader of the screen`); return; }
  const n = `by-hand-${shape}`, h = await ask('/hand');
  await d.step(`${n}: a cardholder signs in`, async () => {
    await ask('/person?who=visitor'); await d.launch(); await press('Decline'); await press('Sign in'); await write('Email', 'someone@example.test'); await look(`${n}-email-typed`);
    await d.open(h.link, 7000); await look(`${n}-cardholder-in`);
  });
  await d.step(`${n}: the team signs in`, async () => {
    await ask('/person?who=visitor'); await d.launch(); await d.open('staff', 3000); await look(`${n}-team-sign-in`);
    await write('Email', h.team.email); await write('Password', h.team.password); if (!blind) d.enter(); await sleep(5000);
    await write('Code from your authenticator app', h.team.code); if (!blind) d.enter(); await sleep(6000); await look(`${n}-team-in`);
    if (!blind && !spot(d.tree(), 'Today', { tab: true })) throw new Error('the Team portal did not open');
  });
}
const walk = (w, shape) => (w === 'by-hand' ? byHand(shape) : tour(w, shape));

for (const w of who) {
  if (kind !== 'duo') { await d.step(w, () => d.film(`${w}-video`, () => walk(w, 'tall'))); continue; }
  await d.step(`${w} folded`, async () => { d.duo('close'); await sleep(2000); await walk(w, 'folded'); });
  await d.step(`${w} opened with the last page up`, async () => { d.duo('open', '--duration', 1); await sleep(2500); await look(`${w}-opened-same-page`); });
  if (w !== 'by-hand') await d.step(`${w}: the first page while the phone folds and opens`, async () => {
    await d.launch(); d.duo('close', '--duration', 1); await sleep(2500); await look(`${w}-start-folds`); d.duo('open', '--duration', 1); await sleep(2500); await look(`${w}-start-opens`);
  });
  await d.step(`${w} open`, () => d.film(`${w}-video`, async () => { d.duo('rotate', 'landscape'); await sleep(1500); await walk(w, 'open'); d.duo('rotate', 'portrait'); await sleep(2000); await look(`${w}-turned-same-page`); d.duo('rotate', 'landscape'); }));
}
// The card on the Lock Screen and in the Dynamic Island, last because it leaves the phone locked. Apple's simctl cannot put a widget on
// the Home Screen, so the widget is looked at by hand (docs/apps/native-publish.md, step 4).
if (kind === 'iphone' && who.includes('cardholder')) await d.step('a top-up outside the app', async () => {
  await ask('/topup'); await ask('/person?who=cardholder'); await d.launch(); await sleep(4000);
  d.home(); await sleep(3000); await d.picture('cardholder-island');
  await d.lock(); await d.picture('cardholder-lock-screen');
});
await d.step('errors the app reported', async () => { for (const e of await ask('/errors')) d.fault(`${e.kind} on ${e.path}: ${e.message}`); });
d.finish();
