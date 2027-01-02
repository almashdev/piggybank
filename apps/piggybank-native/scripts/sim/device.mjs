// One Simulator of this Mac, for the pictures of the app (look.mjs here and ../shots/ios.mjs): finds or makes it, starts it,
// takes pictures and videos, taps and types. Apple's simctl can neither touch nor fold: axe (AXe, iPhone and iPad, and it reads
// what is on the screen) and duoctl (DUOCTL, the iPhone Duo) do.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { innerScreen, sized } from './screen.mjs';

export const BUNDLE = 'cards.piggybank.app', SCHEME = 'piggybank', KINDS = ['duo', 'iphone', 'ipad'];
const NO_HAND = /could not establish simulator input/;   // nothing was sent
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const why = (e) => String(e.stderr || e.message).trim().slice(0, 300);
const sh = (cmd, args, o = {}) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 180_000, maxBuffer: 64e6, stdio: ['ignore', 'pipe', 'pipe'], ...o });
const sim = (...a) => sh('xcrun', ['simctl', ...a]);

/** A device of the newest iOS on this Mac, made when the Mac does not have it yet. */
function find(kind) {
  const want = { duo: /iPhone-Duo$/, iphone: /iPhone-\d+-Pro$/, ipad: /iPad-Pro-13-inch/ }[kind];
  const newest = (a, b) => b.localeCompare(a, 'en', { numeric: true });
  const have = Object.entries(JSON.parse(sim('list', 'devices', 'available', '-j')).devices).flatMap(([rt, ds]) => ds.map((d) => ({ ...d, rt }))).filter((d) => want.test(d.deviceTypeIdentifier));
  have.sort((a, b) => newest(a.rt, b.rt) || newest(a.deviceTypeIdentifier, b.deviceTypeIdentifier));
  if (have[0]) return have[0].udid;
  const runtime = JSON.parse(sim('list', 'runtimes', '-j')).runtimes.filter((r) => r.isAvailable && r.platform === 'iOS').sort((a, b) => newest(a.version, b.version))[0];
  const type = JSON.parse(sim('list', 'devicetypes', '-j')).devicetypes.map((t) => t.identifier).filter((t) => want.test(t)).sort(newest)[0];
  if (!runtime || !type) throw new Error(`this Mac has no ${kind} Simulator (the iPhone Duo needs Xcode 27.1 or newer)`);
  return sim('create', `pictures-${kind}`, type, runtime.identifier).trim();
}

/** Starts the Simulator with the app on it. `finish` writes result.json and ends the run: red when anything went wrong. */
export async function start({ kind, app, out, hand = false }) {
  mkdirSync(out, { recursive: true });
  const began = Date.now(), id = find(kind), result = { kind, pictures: [], faults: [], notes: [] };
  const say = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
  const fault = (m) => { result.faults.push(m); console.log(`::error::${kind}: ${m}`); };
  const duo = (...a) => sh('python3', [process.env.DUOCTL, '-d', id, ...a.map(String)]);
  /** Once more after ten seconds: a small Mac that is busy answers "timed out" to a link or a fold that works a moment later. */
  const again = async (run) => { try { return run(); } catch (e) { console.log(`once more: ${why(e)}`); await sleep(10_000); return run(); } };
  /** AXe refuses an input on a busy Mac and says that nothing was sent: then, and only then, it is safe to send it again. After an input
   *  that was cut off it refuses every later one until the file it names is deleted: one late tap once cost a person's whole visit. */
  const axe = (...a) => {
    for (let i = 0; ; i++) try { return sh('axe', [...a.map(String), '--udid', id], { timeout: 60_000, killSignal: 'SIGKILL' }); } catch (e) {
      // one that hangs keeps the screen for itself, and every later one "could not establish simulator input" (iPad, 26 Dec: a whole walk)
      spawnSync('pkill', ['-9', '-x', 'axe']);
      const m = why(e), lock = /nothing was sent.* delete (\/\S+\.quarantine\.json)/s.exec(m)?.[1];
      if (i === 8 || !(lock || /No input was sent/.test(m) || (i < 2 && NO_HAND.test(m)))) throw e;
      if (lock) { say('taps were blocked after one that was cut off, allowed again'); rmSync(lock, { force: true }); }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 4000 * (i + 1));
    }
  };
  const running = () => (spawnSync('xcrun', ['simctl', 'spawn', id, 'launchctl', 'list'], { encoding: 'utf8', timeout: 60_000 }).stdout ?? '').includes(BUNDLE);
  // Two hands that spoil each other until the Simulator starts again: after Apple's test tool AXe reads an empty screen (Jan 1: "nothing is
  // called Decline" on a good page), and after AXe typed the phone hides its own keyboard. `finger`: what comes next is Apple's tool.
  let apple = false, typed = false, shape = [];   // shape: how the Duo was last folded and turned, for after a restart
  const launch = async ({ finger = false } = {}) => { if (finger ? typed : apple) return restart(); sim('launch', '--terminate-running-process', id, BUNDLE); await sleep(9000); };
  const bar = () => sim('status_bar', id, 'override', '--time', '9:41', '--batteryState', 'charged', '--batteryLevel', '100');
  const boot = () => { sim('boot', id); sh('xcrun', ['simctl', 'bootstatus', id, '-b'], { timeout: 900_000 }); };
  const restart = async () => { sim('shutdown', id); boot(); await sleep(20_000); bar(); apple = typed = false; for (const how of shape) { await again(() => duo(...how)); await sleep(2500); } await launch(); };
  let hangs = 0;
  /** Two seconds of what the app's threads do, and the busiest calls of its first thread in the log. */
  const stuck = () => {
    try {
      const pid = sh('pgrep', ['-nf', `${id}.*/PiggyBank$`]).trim(), file = join(out, `stuck-${++hangs}.txt`);
      sh('sample', [pid, '2', '-mayDie', '-file', file]);
      const main = readFileSync(file, 'utf8').split('\n').filter((l) => /^\s+[+!:| ]*\d+ /.test(l)).slice(0, 90).join('\n');
      console.log(main); return `see stuck-${hangs}.txt`;
    } catch (e) { return `no picture of its threads: ${why(e)}`; }
  };
  let screen;
  /** simctl names the screens of the iPhone Duo only in its refusal: "--display=3  LCD-1 (primary-1) 2007x2853" is the inner one. */
  const inner = () => {
    if (kind !== 'duo') return [];
    if (!screen) { const t = spawnSync('xcrun', ['simctl', 'io', id, 'recordVideo', '--force', join(out, 'screen.mp4')], { encoding: 'utf8', timeout: 15_000, killSignal: 'SIGINT' }); rmSync(join(out, 'screen.mp4'), { force: true }); screen = innerScreen(`${t.stdout}${t.stderr}`); }
    return screen ? [`--display=${screen}`] : [];
  };
  const d = {
    id, kind, out, result, say, fault, duo, sim: (...a) => sim(...a), launch,
    /** Both hands right again, before a film: a recording ends when the phone starts anew. */
    fresh: async () => { if (apple || typed) await restart(); },
    stop: () => { spawnSync('xcrun', ['simctl', 'terminate', id, BUNDLE]); },
    /** A link that is not answered in time has a second try. When that one fails too the app is stuck: that is a fault, what its threads
     *  were doing is kept beside the pictures (stuck-1.txt), and the app starts anew so the pages after it are still seen. */
    open: async (path, ms = 3000) => {
      const go = () => sim('openurl', id, `${SCHEME}://${path}`);
      try { await again(go); } catch (e) {
        fault(`the app was stuck when ${path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'one')} was opened: ${stuck()}`);
        await launch(); go();
      }
      await sleep(ms);
    },
    fold: async (how, ...a) => { shape = how === 'rotate' ? [...shape.filter(([h]) => h !== 'rotate'), [how, ...a]] : [[how], ...shape.filter(([h]) => h === 'rotate')]; await again(() => duo(how, ...a)); await sleep(2500); },
    async picture(name) {
      const file = join(out, `${name}.png`);
      try {
        if (kind === 'duo') duo('screenshot', file); else sim('io', id, 'screenshot', file);
        const size = sh('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file]).match(/\d+$/gm).join('x'), alive = running();
        result.pictures.push({ name, size, alive });
        say(`${name} ${size}${alive ? '' : ' APP NOT RUNNING'}`);
        if (!alive) { fault(`the app was not running at ${name}`); await launch(); }
      } catch (e) { fault(`no picture of ${name}: ${why(e)}`); }
    },
    /** A video of what `run` does. The iPhone Duo has two screens and simctl asks which one: the inner one, so film it while it is open. */
    async film(name, run) {
      const file = join(out, `${name}.mp4`), p = spawn('xcrun', ['simctl', 'io', id, 'recordVideo', ...inner(), '--codec', 'h264', '--force', file], { stdio: ['ignore', 'pipe', 'pipe'] });
      let words = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (b) => { words = (words + b).slice(-600); });
      const gone = new Promise((r) => { p.once('exit', r); p.once('error', r); });
      await sleep(2000);
      try { await run(); } finally { p.kill('SIGINT'); await Promise.race([gone, sleep(30_000)]); }
      if (!existsSync(file) || statSync(file).size < 10_000) d.note(`no video ${name}: ${words.trim() || 'the recorder said nothing'}`);
    },
    /** Something this Mac could not do. It is not a fault of the app, so the run stays green, and result.json keeps it. */
    note(m) { result.notes.push(m); console.log(`::warning::${kind}: ${m}`); },
    print: (name) => createHash('sha256').update(readFileSync(join(out, `${name}.png`))).digest('hex'),
    /** `twice`: a step that may be done again from its start (it opens a tab, or begins as a new visitor) is, when AXe could not touch. */
    step: async (name, run, { twice = false } = {}) => {
      say(`== ${name}`);
      for (let i = 0; ; i++) try { return await run(); } catch (e) {
        if (!i && NO_HAND.test(why(e))) { say('no finger on this Simulator: it starts again'); await restart(); continue; }
        if (!twice || i || !/input was|Input stopped|^the finger/i.test(why(e))) { fault(`${name}: ${why(e)}`); return; }
        say(`once more from the start: ${why(e)}`); await sleep(20_000);
      }
    },
    /** Apple's own test tool, for what a tap by place cannot prove: words with the phone's keyboard up and a photo from its picker. HAND: the kit's
     *  sim-hand.mjs, whose head lists the steps. */
    hand: (steps, opened = false) => {
      apple = true;
      const r = spawnSync(process.execPath, [process.env.HAND, '--id', id, '--bundle', BUNDLE, '--out', out, ...(opened ? ['--opened'] : []), JSON.stringify(steps)], { encoding: 'utf8', timeout: 1_500_000, maxBuffer: 64e6 });
      const said = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim(); say(said.slice(0, 1500));
      if (r.status !== 0) throw new Error(`the finger: ${said.split('\n').filter((l) => /error/.test(l)).join(' ').slice(-270) || `it stopped (${r.signal ?? r.status})`}`);
    },
    /** A picture in the phone's Photos, for a form that asks for one. */
    photo: (file) => sim('addmedia', id, file),
    /** What is on the screen, as VoiceOver would read it. */
    tree: () => { const t = JSON.parse(axe('describe-ui')); return kind === 'duo' ? sized(t, shape) : t; },
    tapAt: (x, y) => (kind === 'duo' ? duo('tap', x, y) : axe('tap', '-x', x, '-y', y)),
    swipe: (x1, y1, x2, y2) => (kind === 'duo' ? duo('swipe', x1, y1, x2, y2) : axe('swipe', '--start-x', x1, '--start-y', y1, '--end-x', x2, '--end-y', y2)),
    /** On the iPhone Duo in small pieces: a long one is cut off on a busy Mac. */
    type: (text) => { typed = true; for (const t of kind === 'duo' ? text.match(/.{1,3}/gs) ?? [] : [text]) axe('type', t); }, enter: () => axe('key', 40),
    home: () => axe('button', 'home'),
    /** The Lock Screen: the side button turns the screen off, and on again. */
    lock: async () => { axe('button', 'lock'); await sleep(2500); axe('button', 'lock'); await sleep(2500); },
    finish() {
      // an app that closed by itself leaves the iPhone's own report, also when the next start hid it
      const at = join(homedir(), 'Library/Logs/DiagnosticReports');
      for (const f of existsSync(at) ? readdirSync(at).filter((n) => /^PiggyBank.*\.ips$/.test(n) && statSync(join(at, n)).mtimeMs >= began) : []) { copyFileSync(join(at, f), join(out, f)); fault(`the app closed by itself: ${f}`); }
      writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 1)); say(`${result.pictures.length} pictures, ${result.faults.length} faults`); process.exit(result.faults.length ? 1 : 0);
    }
  };
  say(`device ${id}`);
  spawnSync('defaults', ['write', 'com.apple.iphonesimulator', 'ConnectHardwareKeyboard', '-bool', 'false']);
  boot();
  // somebody types a password: without this the phone's own "Save Password?" stands over the page, and no reader of the screen sees it
  if (hand) {
    sim('shutdown', id);
    const at = join(homedir(), 'Library/Developer/CoreSimulator/Devices', id, 'data/Containers/Shared/SystemGroup/systemgroup.com.apple.configurationprofiles/Library/ConfigurationProfiles');
    for (const f of ['UserSettings.plist', 'EffectiveUserSettings.plist', 'PublicInfo/PublicEffectiveUserSettings.plist']) { const r = spawnSync('plutil', ['-replace', 'restrictedBool.allowPasswordAutoFill.value', '-bool', 'NO', join(at, f)], { encoding: 'utf8' }); if (r.status) d.note(`the phone may ask to save a password: ${(r.stdout || r.stderr || '').trim().slice(0, 160)}`); }
    boot();
  }
  // a Simulator's first start keeps a small Mac busy for minutes, and an app opened then looks stuck
  for (let i = 0; i < 40 && Number(sh('sysctl', ['-n', 'vm.loadavg']).match(/[\d.]+/)[0]) > 20; i++) await sleep(15_000);
  sim('install', id, app);
  // without this the first link shows "Open in PiggyBank?" over every picture
  spawnSync('xcrun', ['simctl', 'spawn', id, 'defaults', 'write', 'com.apple.launchservices.schemeapproval', `com.apple.CoreSimulator.CoreSimulatorBridge-->${SCHEME}`, BUNDLE]);
  // the phone's own keyboard stays on the screen although axe types as a keyboard on the desk does: a picture must show what it covers
  for (const domain of ['com.apple.Preferences', 'com.apple.keyboard.preferences']) spawnSync('xcrun', ['simctl', 'spawn', id, 'defaults', 'write', domain, 'AutomaticMinimizationEnabled', '-bool', 'NO']);
  bar();
  return d;
}
