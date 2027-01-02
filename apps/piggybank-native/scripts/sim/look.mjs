#!/usr/bin/env node
// The real app on one Simulator, signed in as each made-up person: every tab pressed with a finger, the main pages opened, a
// picture of each and a video per person (.github/workflows/apps-native-look.yml). stack.mjs must be up on this Mac:
//   node look.mjs --kind duo|iphone|ipad --app <App.app> --people http://127.0.0.1:3133 --out <folder> [--only cardholder,admin]
// `by-hand` is one more person: a tester who types and signs in, as a cardholder with the emailed link and as the team with a
// password and a code. `proofs` is the cardholder once more, for what a picture alone does not prove: a photo sent through a form and
// kept by the site, whole sentences in the lowest field and the chat above the keyboard, an answer in the chat, a form that keeps its words while the phone folds, a signature and a slider that keep the finger, and pages opened again without a signal. The run fails when the app stopped, a page shows an error, a press found nothing or a picture is
// missing; result.json says which. What it could not press it still opens by its link, so one fault never costs the other pictures.
import { start, sleep, why, KINDS } from './device.mjs';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { drag, spot, tabSpot, trouble, words } from './screen.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const kind = arg('kind'), app = arg('app'), out = arg('out'), from = arg('people'), only = (arg('only') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
if (!KINDS.includes(kind) || !app || !out || !from) { console.error('usage: see the top of this file'); process.exit(2); }
if ((!only.length || only.includes('proofs')) && !existsSync(process.env.HAND ?? '')) { console.error(`the finger is not at HAND (${process.env.HAND}): nothing it proves would be looked at`); process.exit(2); }
const ask = async (path) => { const r = await fetch(`${from}${path}`); if (!r.ok) throw new Error(`the demo stack said ${r.status} to ${path}`); return r.json(); };
const people = await ask('/people'), names = ['proofs', ...Object.keys(people), 'by-hand'], who = names.filter((n) => !only.length || only.includes(n));
if (only.some((n) => !names.includes(n))) { console.error(`--only knows: ${names.join(', ')}`); process.exit(2); }
const d = await start({ kind, app, out, hand: who.includes('by-hand') });

// The reader of the screen can fail on a busy Mac. Each person starts with a new try; after three it is given up for that person: the
// pages open by their links, and on the iPhone Duo the tabs are pressed by their place (tabSpot), which needs no reader.
let blind = false;
const eyes = async () => { for (let i = 0; i < 3; i++) { try { d.tree(); blind = false; return; } catch (e) { if (i === 2) { if (kind === 'duo') d.note(`the screen could not be read: ${why(e)}`); else d.fault(`the screen could not be read, so nothing is pressed: ${why(e)}`); } else await sleep(10_000); } } blind = true; };
const read = () => { try { return d.tree(); } catch (e) { blind = true; const said = `the screen could no longer be read: ${why(e)}`; if (kind === 'duo') d.note(said); else d.fault(`${said}. The tabs after this were not pressed`); return null; } };
/** Starts the app and waits until its first tab stands there: a busy Mac can still show the Home Screen long after the start. */
async function begin(tab) {
  for (let i = 0; i < 3; i++) { await d.launch(); await eyes(); if (blind || !tab) return; for (let k = 0; k < 6; k++) { const t = read(); if (!t || spot(t, tab, { tab: true })) return; await sleep(3000); } d.say(`"${tab}" is not there yet, starting again`); }
}
/** A picture, and a fault when the page shows an error. */
async function look(name) {
  await d.picture(name); let t = blind ? null : trouble(read() ?? []);
  // a busy Mac can answer later than the app waits: the button under the message is pressed once, as a person would, and the page must then come
  const once = t && /No connection/.test(t) ? spot(read() ?? [], 'Try again') : null;
  if (once) { d.note(`${name}: no answer in time, "Try again" pressed`); d.tapAt(once.x, once.y); await sleep(12_000); await d.picture(name); t = trouble(read() ?? []); }
  if (t) d.fault(`${name} shows "${t}"`);
}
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
const scroll = async () => { if (blind && kind === 'duo') { d.swipe(200, 470, 200, 200); await sleep(1500); return; } const tree = blind ? null : read(); if (tree?.[0]?.frame?.height) { d.swipe(...drag(tree)); await sleep(1500); } };
/** Types into a field and reads it back: a busy Mac cuts a typed word off, and then only what is missing is typed. A password shows dots, so its length counts. */
const write = async (field, text) => {
  await press(field, { field: true }, 1200);
  for (let i = 0, cut = true; i < 5 && !blind; i++) {
    const has = i ? spot(read() ?? [], field, { field: true })?.value ?? '' : '', dots = /^[•●*]+$/.test(has), rest = text.slice(has.length);
    // finished, or the field does not tell what is in it and nothing was cut off
    if (!rest || (has ? !dots && !text.startsWith(has) : !cut)) return;
    try { d.type(rest); cut = false; } catch (e) { if (i === 4 || !/Input stopped|input was/i.test(why(e))) throw e; cut = true; }
    await sleep(800);
  }
};
const slug = (s) => s.toLowerCase().replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'one').replace(/partners\/.*/, 'partner-page').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function tabs(n, list) {
  let last = '';
  for (const [i, t] of list.entries()) await d.step(`${n}: the tab ${t}`, async () => {
    const name = `${n}-tab-${slug(t)}`; let place = blind && kind === 'duo';
    if (!place) try { await press(t, { tab: true }); place = blind && kind === 'duo'; } catch (e) { if (kind !== 'duo') throw e; place = true; }
    if (place) { const at = tabSpot(n.includes('-open'), i, list.length); d.tapAt(at.x, at.y); await sleep(3500); }
    await look(name);
    // pressed without a reader: the picture is the proof that the press did something
    if (place) { const p = d.print(name); if (p === last) throw new Error('the press changed nothing'); last = p; }
  }, { twice: true });
}
/** One person: signs in, presses every tab, moves the first page with a finger, changes portal, then opens the main pages. */
async function tour(w, shape) {
  const p = people[w], n = `${w}-${shape}`;
  await ask(`/person?who=${w}`); await begin(p.tabs[0]); if (p.first) await d.open(p.first);
  await look(`${n}-start`);
  if (w === 'visitor') await d.step(`${n}: the cookie question`, () => press('Decline'));
  if (p.tabs.length) await d.step(`${n}: a finger moves the page`, async () => { await scroll(); await look(`${n}-scrolled`); }, { twice: true });
  await tabs(n, p.tabs);
  // a partner has one page: the film goes down it, part by part
  if (w === 'partner') for (const i of [1, 2, 3]) await d.step(`${n}: part ${i + 1} of the page`, async () => { await sleep(2000); await scroll(); await look(`${n}-page-${i + 1}`); }, { twice: true });
  if (p.portal) await d.step(`${n}: the portal ${p.portal.to}`, async () => { if (blind) await d.open(p.portal.link, 4000); else try { await press(`${p.portal.from}`, { }, 1500); await look(`${n}-portals`); await press(p.portal.to); } catch (e) { if (kind !== 'duo') throw e; d.note(`${n}: ${why(e)}. Opened by its link`); await d.open(p.portal.link, 4000); } await tabs(`${n}-${slug(p.portal.to)}`, p.portal.tabs); });
  for (const path of p.pages) await d.step(`${n}: ${slug(path)}`, async () => { await d.open(path, 4500); await look(`${n}-${slug(path)}`); });
  // the page beside the list is closed: a first page that was up all the time takes the whole room (two halves only: iPad and the open Duo)
  if (p.pages.length && (kind === 'ipad' || shape === 'open')) await d.step(`${n}: the page beside closes`, async () => {
    const [t] = p.tabs; if (p.first) await d.open(p.first); else if (p.portal) await begin(t); if (t) await press(t, { tab: true });
    await d.open(p.pages[0], 4500); await press('Back'); await look(`${n}-beside-closed`);
  });
}
/** A tester with an empty phone: the cookie question, the cardholder's sign-in, then the team's. */
async function byHand(shape) {
  await ask('/person?who=visitor'); await d.launch(); await eyes();
  if (blind) { d.note(`by-hand-${shape}: not done, typing needs a reader of the screen`); return; }
  const n = `by-hand-${shape}`;
  await d.step(`${n}: a cardholder signs in`, async () => {
    const h = await ask('/hand');
    await ask('/person?who=visitor'); await d.launch(); await press('Decline'); await press('Sign in'); await write('Email', 'someone@example.test');
    await d.open(h.link, 7000); await look(`${n}-cardholder-in`);
  }, { twice: true });
  await d.step(`${n}: the team signs in`, async () => {
    const h = await ask('/hand');
    await ask('/person?who=visitor'); await d.launch(); await d.open('staff', 3000); await look(`${n}-team-sign-in`);
    await write('Email', h.team.email); if (!blind) d.enter(); await sleep(2000);   // the keyboard goes, so the page stands still before the next box is touched
    await write('Password', h.team.password); if (!blind) d.enter(); await sleep(5000);
    await write('Code from your authenticator app', h.team.code); if (!blind) d.enter(); await sleep(6000); await look(`${n}-team-in`);
    if (!blind && !spot(d.tree(), 'Today', { tab: true })) throw new Error('the Team portal did not open');
  }, { twice: true });
}
/** Moves the page with a finger until this stands clear of the bar and in its upper three quarters. At the end of the page it goes back up: a quick finger can pass it. */
async function bring(want, how = {}) {
  let up = true, last = '', far = 1;
  for (let i = 0; i < 30; i++) {
    const t = d.tree(), at = spot(t, want, how), h = t[0].frame.height, now = JSON.stringify(t), top = Math.max(h * 0.15, 150);
    if (at && at.y > top && at.y < h * 0.75) return;
    const was = up; if (at) up = at.y >= h * 0.75; else if (now === last) up = !up;
    if (up !== was) far = Math.max(far / 2, 0.25);   // it was passed: shorter from here
    last = now;
    const [x, y1, , end] = drag(t), y2 = Math.round(y1 + (end - y1) * far); d.swipe(...(up ? [x, y1, x, y2] : [x, y2, x, y1])); await sleep(1500);
  }
  await d.picture(`not-found-${slug(want)}`); writeFileSync(join(d.out, `not-found-${slug(want)}.json`), JSON.stringify(d.tree())); throw new Error(`"${want}" did not come up`);
}
// a whole sentence, compared letter by letter: fast letters once landed in the wrong order in a field of one line
const SAID = 'A quiet place near the lake for two people';
/** Words in a field with the phone's own keyboard up: a picture of both, and a fault when the keyboard covers the field. */
const low = (name, field, shape) => d.hand([['type', field, SAID, name]], shape === 'open');
/** A half-filled form while the phone opens and folds again and again: the words stay, and the app stays open. */
const kept = (n) => d.step(`${n}: a form keeps its words while the phone folds and opens`, async () => {
  await ask('/person?who=cardholder'); await d.launch(); await d.open('account/support', 5000); await bring('Your message', { field: true }); await write('Your message', SAID);
  try { for (const [i, how] of ['open', 'close', 'open', 'close', 'open'].entries()) { await d.fold(how, '--duration', 1); await look(`${n}-form-${i + 1}-${how}`); if (!words(d.tree()).includes(SAID)) throw new Error(`the words are gone after ${i + 1} turns`); }
  } finally { await d.fold('close'); }
});
/** Waits for a page without a signal to say what it should, and never what it should not. */
async function without(name, says, never) {
  let t = ''; for (let i = 0; i < 10; i++) { t = words(d.tree()); if (says.test(t)) break; await sleep(3000); }
  await d.picture(name);
  if (!says.test(t)) throw new Error(`the page does not say ${says}`);
  if (never.test(t)) throw new Error('the page shows what no phone may keep');
}
/** What a picture alone does not prove. */
async function proofs(shape) {
  const n = `proofs-${shape}`;
  await ask('/person?who=cardholder'); await begin(people.cardholder.tabs[0]);
  if (blind) { d.note(`${n}: not done, it needs a reader of the screen`); return; }
  await d.step(`${n}: the points slider moves and the page stays`, async () => {
    await d.launch(); await d.open('account/rewards', 5000); await bring('How many points');
    const at = spot(d.tree(), 'How many points'), all = words(d.tree()).match(/(?:Use|for) [\d,]+ points/)?.[0]; d.swipe(at.x + 60, at.y, at.x - 60, at.y); await sleep(1500); await look(`${n}-slider`);
    const now = words(d.tree()).match(/(?:Use|for) [\d,]+ points/)?.[0]; if (!now || now === all) throw new Error(`the slider went from "${all}" to "${now}"`);
  }, { twice: true });
  await d.step(`${n}: a signature keeps its strokes`, async () => {
    await ask('/person?who=starter'); await d.launch(); await d.open('staff/agreement', 5000); await bring('Signature box');
    const at = spot(d.tree(), 'Signature box'); const stroke = (...a) => { try { d.swipe(...a); } catch (e) { if (!/Input stopped/.test(why(e))) throw e; } };   // one cut off is still a stroke: the page says below what it kept
    stroke(at.x - 60, at.y - 45, at.x - 60, at.y + 45); await sleep(1000); stroke(at.x - 100, at.y, at.x + 100, at.y); await sleep(1500); await look(`${n}-signature`);
    const t = d.tree(), now = spot(t, 'Signature box'); if (!now || Math.abs(now.y - at.y) > 3 || !/Signature drawn/.test(words(t))) throw new Error('the page moved or went away under a stroke');
  }, { twice: true });
  // the parts that were on the website only (REQ-092), as an Admin
  await d.step(`${n}: where leads come from`, async () => { await ask('/person?who=owner'); await d.launch(); await d.open('staff/leads', 5000); await press('Dashboard', {}, 4000); await look(`${n}-lead-dashboard`); }, { twice: true });
  await d.step(`${n}: several posts to approve`, async () => { await d.open('admin/social', 5000); const t = spot(d.tree(), (words(d.tree()).match(/Approve several, \d+ are ready/) ?? [''])[0]); if (!t) throw new Error('no post waits'); d.tapAt(t.x, t.y); await sleep(2500); await press('Select all', {}, 1500); await look(`${n}-approve-several`); }, { twice: true });
  await d.step(`${n}: an account read only`, async () => {
    await d.launch(); await d.open(people.support.pages.find((p) => p.startsWith('staff/cardholders/')), 6000); await press('Account actions', {}, 2500); await bring('View account (read only)'); await press('View account (read only)', {}, 6000); await look(`${n}-view-card`);
    await press('More', { tab: true }, 2500); await look(`${n}-view-more`); await press('Leave', {}, 4000); await look(`${n}-view-left`);
  }, { twice: true });
  if (kind === 'iphone') await onPhone(n);
  if (shape === 'folded') await kept(n);
  // last, because the reader of the screen is blind after Apple's tool
  await d.step(`${n}: the chat above the keyboard`, async () => { await ask('/person?who=cardholder'); await d.launch({ finger: true }); await d.open('account/support', 5000); low(`${n}-chat`, 'Your message', shape); }, { twice: true });
  await d.step(`${n}: the lowest field above the keyboard`, async () => { await d.launch({ finger: true }); await d.open('account/support', 5000); low(`${n}-lowest-field`, 'What do they show? (optional)', shape); }, { twice: true });
  await d.step(`${n}: a long box low on a page stands whole above the keyboard`, async () => { await d.launch({ finger: true }); await d.open('account', 5000); low(`${n}-long-box`, 'Ask support', shape); }, { twice: true });
  await d.step(`${n}: the website chat with its answer in sight`, async () => {
    await ask('/person?who=visitor'); await d.launch({ finger: true });
    d.hand([['tap', 'Chat with us'], ['type', 'Your message', 'How much does a top-up cost?', `${n}-site-chat`], ['tap', 'Send'], ['tap', 'Allow and send'], ['see', 'PiggyBank assistant'], ['shot', `${n}-site-chat-answer`]], shape === 'open');
  }, { twice: true });
}
/** The photo and the signal: once, on the iPhone. */
async function onPhone(n) {
  await ask('/person?who=cardholder');
  await d.step(`${n}: a photo is sent and kept`, async () => {
    d.photo(join(import.meta.dirname, '../../assets/icon.png')); const { photos } = await ask('/stored'), kept = async (tries) => { for (let i = 0; i < tries; i++) { if ((await ask('/stored')).photos > photos) return true; await sleep(3000); } return false; };
    await d.launch({ finger: true }); await d.open('account/support', 5000); d.hand([['press', 'Choose photos'], ['photo', `${n}-photo`]]);
    if (!(await kept(15))) { await d.picture(`${n}-photo-not-sent`); throw new Error('the site did not keep the photo'); }
    await d.launch(); await d.open('account/support', 6000); await bring('Open the photo'); await look(`${n}-photo-kept`);
  }, { twice: true });
  await d.step(`${n}: the team opens the photo`, async () => {
    await ask('/person?who=support'); await d.launch(); await d.open(people.support.pages.find((p) => p.startsWith('staff/cardholders/')), 6000); await bring('Open the photo'); await press('Open the photo', {}, 4000); await look(`${n}-team-photo`);
    await ask('/person?who=cardholder'); await d.launch();
  }, { twice: true });
  const card = people.cardholder.pages.find((p) => p.endsWith('/reveal')), secret = /\d{4}[ -]?\d{4}[ -]?\d{4}/;
  // the last two are never kept: they say that there is no connection, and nothing of the person
  const again = [['fees', 'fees', /Weak or no signal\. This page is from/, /This page did not open/], ['account/cards', 'cards', /This is the copy from/, secret],
    [card, 'card-details-not-kept', /No connection/, secret], ['account/security', 'security-not-kept', /No connection/, /@example\.test|copy from/]];
  await d.step(`${n}: the signal goes`, async () => { await ask('/person?who=cardholder'); await d.launch(); for (const [p] of again) await d.open(p, 5000); await ask('/signal?on=0'); await d.launch(); });   // started anew, so what it shows comes from the phone's own copy
  for (const [p, name, says, never] of again) await d.step(`${n}: ${name} without a signal`, async () => { await d.open(p, 3000); await without(`${n}-no-signal-${name}`, says, never); });
  await d.step(`${n}: the signal comes back`, () => ask('/signal?on=1'));
}
const walk = (w, shape) => (w === 'by-hand' ? byHand(shape) : w === 'proofs' ? proofs(shape) : tour(w, shape));

for (const w of who) {
  await d.step(`${w}: both hands ready`, () => d.fresh());
  // no video of the proofs: a Mac that records as well refuses taps
  if (kind !== 'duo') { await d.step(w, () => w === 'proofs' ? walk(w, 'tall') : d.film(`${w}-video`, () => walk(w, 'tall'))); continue; }
  await d.step(`${w} folded`, async () => { await d.fold('close'); await d.fold('rotate', 'portrait'); await walk(w, 'folded'); });
  if (w !== 'proofs') await d.step(`${w} opened with the last page up`, async () => { await d.fold('open', '--duration', 1); await look(`${w}-opened-same-page`); await d.fold('close', '--duration', 1); await look(`${w}-folded-again`); });
  if (people[w]) await d.step(`${w}: the first page while the phone folds and opens`, async () => {
    await begin(people[w].tabs[0]); await d.fold('close', '--duration', 1); await look(`${w}-start-folds`); await d.fold('open', '--duration', 1); await look(`${w}-start-opens`);
  });
  await d.step(`${w} open`, async () => { await d.fresh(); const film = w === 'proofs' ? (_, run) => run() : d.film; await film(`${w}-video`, async () => { await d.fold('open'); await d.fold('rotate', 'landscape'); await walk(w, 'open'); if (w === 'proofs') return; await d.fold('rotate', 'portrait'); await look(`${w}-turned-same-page`); await d.fold('rotate', 'landscape'); }); });
}
// The card on the Lock Screen and in the Dynamic Island, last because it leaves the phone locked. Apple's simctl cannot put a widget on
// the Home Screen, so the widget is looked at by hand (docs/apps/native-publish.md, step 4).
if (kind === 'iphone' && who.includes('cardholder')) await d.step('a top-up outside the app', async () => {
  await ask('/topup'); await ask('/person?who=cardholder'); await d.launch(); await sleep(4000);
  d.home(); await sleep(3000); await d.picture('cardholder-island');
  await d.lock(); await d.picture('cardholder-lock-screen');
}, { twice: true });
await d.step('errors the app reported', async () => { for (const e of await ask('/errors')) d.fault(`${e.kind} on ${e.path}: ${e.message}`); });
d.finish();
