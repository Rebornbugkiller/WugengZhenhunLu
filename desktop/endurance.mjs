/**
 * Observe and play the installed Mac game with real-time Chromium input.
 * No QA build, imports from the game, storage writes, synthetic clock, or extra browser.
 */
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const { values } = parseArgs({
  options: {
    version: { type: 'string' },
    out: { type: 'string' },
    check: { type: 'boolean' },
    help: { type: 'boolean' },
    root: { type: 'string', default: 'release' },
  },
});
if (values.help) {
  console.log('node desktop/endurance.mjs --version 1.1.3 [--out path] [--check] [--root release]');
  console.log(
    'Default verification/<version>/desktop-endurance. --check reads bundle version and exits without launching the game.',
  );
  process.exit(0);
}
assert.match(values.version || '', /^\d+\.\d+\.\d+$/, 'Specify the expected release using --version X.Y.Z');
const app = resolve(values.root, 'mac-arm64/五更镇魂录.app/Contents');
const version = execFileSync(
  '/usr/bin/plutil',
  ['-extract', 'CFBundleShortVersionString', 'raw', join(app, 'Info.plist')],
  { encoding: 'utf8' },
).trim();
assert.equal(version, values.version, 'The desktop bundle is a different version');
const maxMinutes = 85;
const softEnd = maxMinutes * 60 - 50;
const output = resolve(values.out || join('verification', version, 'desktop-endurance'));
if (values.check) {
  console.log({ version, app, output });
  process.exit(0);
}
mkdirSync(output, { recursive: true });
assert(!existsSync(join(output, 'summary.json')), 'Existing test results found. Pass a new --out directory.');
writeFileSync(join(output, 'events.jsonl'), '', { flag: 'wx' });
const began = Date.now();
const activeStart = performance.now();
const time = () => (Date.now() - began) / 1000;
const round = (n) => Math.round(n * 100) / 100;
const now = () => new Date().toISOString();
const profile = mkdtempSync(join(tmpdir(), 'wugeng-desktop-' + version + '-'));
const summary = {
  start: now(),
  version,
  status: 'running',
  driverPid: process.pid,
  method:
    'Mac arm64 release. Single isolated profile. Native CDP inputs and HUD. rAF intervals include reward screens, exclude hub and restart.',
  goals: { fullNights: 2, targetNights: 3, maxMinutes },
  runs: [],
  completedNights: 0,
  deaths: 0,
  errors: [],
  warnings: [],
  screenshots: [],
  raf: { frames: 0, elapsedMs: 0, worstMs: 0, over100: 0, over250: 0, over1000: 0 },
};
function log(type, item = {}) {
  const event = { at: now(), wallSec: time(), type, ...item };
  appendFileSync(join(output, 'events.jsonl'), JSON.stringify(event) + '\n');
  if (type !== 'sample' && type !== 'level') console.log(event.at, type, JSON.stringify(item).slice(0, 380));
}
function save() {
  summary.updated = now();
  summary.wallSec = time();
  const tmp = join(output, 'summary.tmp');
  writeFileSync(tmp, JSON.stringify(summary, null, 2) + '\n');
  renameSync(tmp, join(output, 'summary.json'));
}
function problem(kind, err) {
  const message = String(err).slice(0, 1000);
  const items = kind === 'error' ? summary.errors : summary.warnings;
  if (items.length >= 100 || items.includes(message)) return;
  items.push(message);
  log(kind, { message });
  save();
}
async function bounded(operation, seconds, label) {
  let timer, slow;
  try {
    if (seconds > 20) slow = setTimeout(() => log('slow', { label, limit: seconds }), 15000);
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error(label + ' timeout after ' + seconds + 's')), seconds * 1000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    clearTimeout(slow);
  }
}
const key = 'wugeng_zhenhun_save_v1';
async function readSave() {
  return await page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    const backup = localStorage.getItem(key + '_backup');
    if (backup) JSON.parse(backup);
    if (!raw) return null;
    const {
      totalKills,
      coins,
      victories,
      sealedVictories,
      bestSurvivalSec,
      unlockedCharacters,
      unlockedEvolutions,
      upgrades,
    } = JSON.parse(raw);
    return {
      totalKills,
      coins,
      victories,
      sealedVictories,
      bestSurvivalSec,
      unlockedCharacters,
      unlockedEvolutions,
      upgrades,
      backup: !!backup,
    };
  }, key);
}
// The JS handle closes over measurements only. It never touches the game's objects.
function makeObserver() {
  let last = 0,
    frames = 0,
    duration = 0,
    worst = 0,
    over100 = 0,
    over250 = 0,
    over1000 = 0,
    lost = false;
  document.querySelector('canvas').addEventListener('webglcontextlost', () => (lost = true));
  const raf = (t) => {
    if (last > 0 && t > last) {
      const d = t - last;
      frames++;
      duration += d;
      worst = Math.max(worst, d);
      if (d > 100) over100++;
      if (d > 250) over250++;
      if (d > 1000) over1000++;
    }
    last = t;
    requestAnimationFrame(raf);
  };
  requestAnimationFrame(raf);
  const q = (s) => document.querySelector(s),
    all = (s) => Array.from(document.querySelectorAll(s));
  const text = (s) => q(s)?.textContent.trim() || '';
  return (reset) => {
    const raf = { frames, elapsedMs: duration, worstMs: worst, over100, over250, over1000 };
    frames = duration = worst = over100 = over250 = over1000 = 0;
    if (reset) {
      last = 0;
      return;
    }
    const [mm, ss] = text('#hud-watch-timer').split(' ')[0].split(':').map(Number);
    const [lv, hp, maxHp] = (text('#hud-xp-text').match(/\d+/g) || []).slice(0, 3).map(Number);
    const modal = q('.dialog:not([hidden])');
    const action = ['retry', 'choice', 'recipe', 'branch', 'continue', 'resume'].find((a) =>
      q('.dialog:not([hidden]) [data-' + a + ']:enabled'),
    );
    const choices = action
      ? all('[data-' + action + ']:enabled').map(
          (b) => b.querySelector('h3')?.textContent?.trim() || b.textContent.trim(),
        )
      : [];
    const equip = Object.fromEntries(all('.equip-slot[title]').map((e) => [e.title, e.textContent.trim()]));
    const marker = all('.compass-marker:not([hidden])')
      .filter((e) => e.textContent.includes('宝箱'))
      .map((e) => ({
        distance: Number(e.textContent.match(/\d+/)?.[0]) * 32,
        angle: parseFloat(e.querySelector('i').style.transform.slice(7)),
      }))
      .sort((a, b) => a.distance - b.distance)[0];
    return {
      elapsed: mm * 60 + ss,
      lv,
      hp,
      maxHp,
      kills: +text('#hud-kills'),
      coins: +text('#hud-coins'),
      equip,
      hero: q('#hud-barrage')?.dataset.hero,
      boss: q('#hud-boss-panel')?.style.display !== 'none' ? text('#hud-boss-title') : '',
      action,
      choices,
      heading: modal ? text('#dialog-heading') : '',
      marker,
      scores: action === 'retry' ? all('.score h3').map((e) => e.textContent.trim()) : undefined,
      cause: action === 'retry' ? text('.last-blow') : undefined,
      hidden: document.hidden,
      lost,
      raf,
      heapMiB: performance.memory?.usedJSHeapSize / 1048576,
    };
  };
}
function addFrames(stats, s) {
  for (const k of ['frames', 'elapsedMs', 'over100', 'over250', 'over1000']) stats[k] += s[k];
  stats.worstMs = Math.max(stats.worstMs, s.worstMs);
}
function framesNow(stats) {
  return {
    ...stats,
    elapsedMs: round(stats.elapsedMs),
    worstMs: round(stats.worstMs),
    fps: stats.elapsedMs ? round((stats.frames * 1000) / stats.elapsedMs) : null,
  };
}
const zero = () => ({ frames: 0, elapsedMs: 0, worstMs: 0, over100: 0, over250: 0, over1000: 0 });
const compact = (s) => ({
  elapsed: s.elapsed,
  level: s.lv,
  hp: s.hp,
  maxHp: s.maxHp,
  kills: s.kills,
  coins: s.coins,
  boss: s.boss,
  heapMiB: round(s.heapMiB),
  hidden: s.hidden,
});
const heroes = ['sword_immortal', 'talisman_master'];
const value = {
  辟邪古玉: 18,
  净水葫芦: 18,
  招财五帝钱: 19,
  天师法印: 16,
  百年朱砂: 14,
  乾坤罗盘: 9,
  犀角灵香: 6,
  神行草鞋: 3,
  子母铜钱剑: 15,
  镇尸阳火符: 15,
  糯米阳火坛: 16,
  桃木辟邪剑: 13,
  引魂三清铃: 15,
  阴司勾魂锁: 11,
  八卦照妖镜: 9,
  鲁班墨斗线: 6,
};
const link = {
  百年朱砂: '桃木辟邪剑',
  天师法印: '镇尸阳火符',
  犀角灵香: '引魂三清铃',
  乾坤罗盘: '八卦照妖镜',
  神行草鞋: '鲁班墨斗线',
  招财五帝钱: '子母铜钱剑',
  净水葫芦: '糯米阳火坛',
  辟邪古玉: '阴司勾魂锁',
};
function score(s, name) {
  const level = Number(s.equip[name] || 0);
  if (name in link) {
    if (name === '辟邪古玉' && !level) return 25;
    if (!level && s.equip[link[name]]) return 24;
    if (name === '净水葫芦' && s.hp < s.maxHp * 0.8) return 26;
    return value[name];
  }
  if (!value[name]) return /糯米|回血|气血/.test(name) && s.hp < s.maxHp ? 22 : 0;
  return value[name] + (level ? 3 + level * 0.6 : 0);
}
let page,
  browser,
  child,
  exited,
  observer,
  closing = false,
  signal = '',
  fatal = '',
  held = '';
async function move(keys) {
  const prev = held;
  for (const k of prev) if (!keys.includes(k)) await page.keyboard.up(k);
  for (const k of keys) if (!prev.includes(k)) await page.keyboard.down(k);
  held = keys;
}
function route(run, s, delta) {
  const speed = (run.hero === heroes[0] ? 162 : 150) * (1 + 0.1 * Number(s.equip['神行草鞋'] || 0));
  if (run.target && held) {
    const step = (speed * Math.min(0.45, delta)) / Math.sqrt(held.length);
    run.target.x -= step * (Number(held.includes('d')) - Number(held.includes('a')));
    run.target.y -= step * (Number(held.includes('s')) - Number(held.includes('w')));
  }
  const m = s.marker;
  if (!run.target && m && m.distance <= 1400 && s.elapsed >= run.seekAfter && s.hp > s.maxHp * 0.45) {
    run.target = { x: m.distance * Math.cos(m.angle), y: m.distance * Math.sin(m.angle), until: s.elapsed + 12 };
    log('follow-compass', { run: run.number, elapsed: s.elapsed, marker: m });
    run.seeks++;
  }
  if (run.target) {
    const { x, y, until } = run.target;
    if (Math.hypot(x, y) < 17 || s.elapsed >= until) {
      delete run.target;
      run.seekAfter = s.elapsed + 8;
    } else {
      return (
        (Math.abs(x) >= 0.42 * Math.abs(y) ? (x < 0 ? 'a' : 'd') : '') +
        (Math.abs(y) >= 0.42 * Math.abs(x) ? (y < 0 ? 'w' : 's') : '')
      );
    }
  }
  // Alternate small and large loops. Drift across scenery and pick up drops on the return arc.
  const dirs = ['d', 'ds', 's', 'as', 'a', 'aw', 'w', 'dw'];
  const sector = Math.floor(run.routeSec / 44),
    phase = run.routeSec % 44;
  const offset = phase < 28 ? Math.floor(phase / 0.875) : Math.floor((phase - 28) / 2);
  return dirs[(offset + sector * 3) % 8];
}
async function shot(label) {
  const filename = label + '.jpg';
  try {
    await page.screenshot({ path: join(output, filename), type: 'jpeg', quality: 82, timeout: 7000 });
    summary.screenshots.push(filename);
  } catch (err) {
    problem('warning', 'screenshot ' + label + ' ' + err);
  }
}
async function purchase() {
  await page.click('#btn-temple');
  const order = ['armor', 'regen', 'magnet', 'might', 'vitality', 'haste', 'amount', 'area'];
  const bought = [];
  for (let p = 0; p < 5; p++) {
    for (const id of order) {
      const option = page.locator('[data-buy="' + id + '"]:enabled');
      if (await option.count()) {
        await option.click();
        bought.push(id);
      }
    }
  }
  await page.keyboard.press('Escape');
  await page.waitForSelector('#btn-play:visible');
  log('temple', { bought, save: await readSave() });
}
async function begin() {
  const number = summary.runs.length + 1;
  if (number > 1) await purchase();
  const before = await readSave();
  const index = (summary.completedNights + 1) % 2,
    hero = heroes[index];
  await page.click('#btn-play');
  await page.waitForSelector('[data-char]:visible');
  await page.keyboard.press(String(index + 5));
  assert.equal(await page.getAttribute('.portrait.picked', 'data-char'), hero);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hud-barrage[data-hero="' + hero + '"]:visible');
  await page.keyboard.press('Escape');
  const toggle = page.locator('[data-auto]');
  await toggle.waitFor({ state: 'visible' });
  const enabled = await toggle.getAttribute('aria-pressed');
  assert.equal(enabled, number === 1 ? 'false' : 'true', 'Default or persisted auto preference changed');
  if (number === 1) await page.keyboard.press('f');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('Escape');
  await toggle.waitFor({ state: 'hidden' });
  const run = {
    number,
    hero,
    started: now(),
    before,
    choices: 0,
    evolutions: 0,
    chests: 0,
    resumes: 0,
    directionChanges: 0,
    routeSec: 0,
    seekAfter: 0,
    seeks: 0,
    raf: zero(),
  };
  summary.active = run;
  log('start', { run: number, hero, before });
  await observer.evaluate((fn) => fn(true));
  save();
  return run;
}
async function finish(run, s) {
  const [clock, kills, coins, lvl, auto] = s.scores;
  run.automatic = Number.parseInt(auto || '0', 10);
  assert.ok(run.automatic + run.choices <= Number(lvl) - 1);
  const [mm, ss] = clock.split(':').map(Number);
  const sec = mm * 60 + ss;
  const victory = ['封棺镇魃', '金鸡破晓'].includes(s.heading);
  const after = await readSave();
  const valid =
    Boolean(after?.backup) &&
    after.totalKills === (run.before?.totalKills || 0) + Number(kills) &&
    after.coins === (run.before?.coins || 0) + Number(coins) &&
    after.victories === (run.before?.victories || 0) + Number(victory) &&
    after.sealedVictories === (run.before?.sealedVictories || 0) + Number(s.heading === '封棺镇魃') &&
    Math.floor(after.bestSurvivalSec) === Math.max(Math.floor(run.before?.bestSurvivalSec || 0), sec);
  Object.assign(run, {
    ended: now(),
    ending: s.heading,
    cause: s.cause,
    elapsedSec: sec,
    kills: +kills,
    earned: +coins,
    level: +lvl,
    victory,
    after,
    valid,
    raf: framesNow(run.raf),
    routeSec: round(run.routeSec),
    equipment: s.equip,
  });
  delete run.target;
  summary.runs.push(run);
  if (victory && sec >= 1200) summary.completedNights++;
  if (s.heading === '魂断长夜') summary.deaths++;
  if (!valid) problem('error', 'Save mismatch after run ' + run.number);
  if (victory && sec < 1200) problem('error', 'Unexpected victory clock ' + clock);
  log('settlement', {
    automatic: run.automatic,
    run: run.number,
    hero: run.hero,
    ending: s.heading,
    clock,
    kills,
    coins,
    lvl,
    valid,
    after,
  });
  delete summary.active;
  save();
  await shot('run-' + run.number + '-result');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#btn-play:visible');
  assert.deepEqual(await readSave(), after);
  log('hub', { run: run.number, preserved: true });
  save();
}
async function play(run) {
  let recent = zero(),
    lastSample = -15,
    lastClock = -1,
    progress = time(),
    prev = time(),
    snapIndex = 0,
    stopping = false,
    lastKeyChange = 0;
  while (!signal) {
    if (fatal) throw Error(fatal);
    const s = await bounded(
      observer.evaluate((fn) => fn(false)),
      60,
      'HUD heartbeat',
    );
    const at = time(),
      gap = at - prev;
    prev = at;
    if (gap > 50) progress = at;
    if (s.lost) throw Error('WebGL context lost');
    if (gap > 3) log('heartbeat-gap', { seconds: round(gap), elapsed: s.elapsed });
    if (s.elapsed > lastClock) {
      progress = at;
      lastClock = s.elapsed;
    }
    if (at - progress > 50) throw Error('HUD stalled at ' + lastClock + 's heading ' + s.heading);
    addFrames(recent, s.raf);
    addFrames(run.raf, s.raf);
    addFrames(summary.raf, s.raf);
    if (s.raf.worstMs > 250)
      log('frame-gap', { run: run.number, elapsed: s.elapsed, ms: round(s.raf.worstMs), hidden: s.hidden });
    if (at - lastSample >= 10 || s.action === 'retry') {
      const sample = { run: run.number, ...compact(s), raf: framesNow(recent) };
      summary.latest = sample;
      summary.overall = framesNow(summary.raf);
      log('sample', sample);
      recent = zero();
      lastSample = at;
      save();
    }
    if (s.action || s.heading) {
      await move('');
      if (s.action === 'retry') {
        await finish(run, s);
        return;
      }
      if (s.action === 'resume') {
        if (stopping) {
          await page.click('[data-end]');
          await page.click('[data-confirm]');
        } else {
          run.resumes++;
          log('resume', compact(s));
          await page.keyboard.press('Escape');
        }
      } else if (s.action === 'continue') {
        run.chests++;
        delete run.target;
        log('chest', { run: run.number, ...compact(s), heading: s.heading });
        await page.keyboard.press('Enter');
      } else if (['choice', 'recipe', 'branch'].includes(s.action)) {
        let pick = 0;
        if (s.action === 'choice') {
          run.choices++;
          const rates = s.choices.map((name) => score(s, name));
          pick = rates.indexOf(Math.max(...rates));
        } else if (s.action === 'branch') {
          run.evolutions++;
          pick = run.hero === heroes[1] ? 1 : 0;
        }
        log(s.action === 'choice' ? 'level' : s.action, {
          run: run.number,
          ...compact(s),
          choices: s.choices,
          picked: s.choices[pick],
        });
        await page.keyboard.press(String(pick + 1));
      } else throw Error('Unrecognized modal ' + s.heading);
    } else if ((performance.now() - activeStart) / 1000 >= softEnd && s.elapsed < 1190) {
      stopping = true;
      await move('');
      await page.keyboard.press('Escape');
    } else {
      run.routeSec += Math.min(gap, 0.4);
      const next = route(run, s, gap);
      if (next !== held) {
        run.directionChanges++;
        lastKeyChange = at;
        await move(next);
      } else if (at - lastKeyChange > 3) {
        await move('');
        await move(next);
        lastKeyChange = at;
      }
      if (s.elapsed >= [20, 1020][snapIndex]) {
        snapIndex++;
        await shot('run-' + run.number + '-field-' + s.elapsed);
      }
    }
    await delay(175);
  }
}
async function main() {
  save();
  log('launch', { version, profile, driverPid: process.pid });
  child = spawn(
    join(app, 'MacOS', '五更镇魂录'),
    [
      '--user-data-dir=' + profile,
      '--remote-debugging-port=0',
      '--start-minimized',
      '--mute-audio',
      '--background-check',
      '--force-device-scale-factor=1',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  summary.desktopPid = child.pid;
  exited = once(child, 'exit').catch(() => []);
  let stderr = '';
  const cdp = await bounded(
    new Promise((ok, fail) => {
      child.stderr.on('data', (buf) => {
        stderr = (stderr + buf.toString()).slice(-6000);
        for (const line of buf.toString().split('\n'))
          if (line.startsWith('[desktop-check]')) {
            log('desktop', { line: line.slice(0, 180), duringCleanup: closing });
            if (line.includes('window-shown')) fatal = 'Unexpected visible window';
          }
        const url = stderr.match(
          /DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[a-z\d-]+)/i,
        );
        if (url) ok(url[1]);
        if (/FATAL|out of memory|CONTEXT_LOST/i.test(buf.toString()))
          problem('error', buf.toString().slice(-500));
      });
      child.once('error', fail);
      child.once('exit', (code, sig) => {
        log('exit', { code, sig });
        if (!closing) {
          fatal = 'Desktop exited ' + code + ' ' + sig;
          fail(Error(fatal + ' ' + stderr.slice(-400)));
        }
      });
    }),
    35,
    'desktop startup',
  );
  browser = await chromium.connectOverCDP(cdp, { timeout: 30000 });
  browser.on('disconnected', () => log('disconnect', { duringCleanup: closing }));
  const context = browser.contexts()[0];
  page = context.pages()[0] || (await context.waitForEvent('page', { timeout: 30000 }));
  page.on('close', () => log('window-closed', { duringCleanup: closing }));
  page.setDefaultTimeout(20000);
  page.on('pageerror', (err) => problem('error', err));
  page.on('crash', () => {
    fatal = 'Renderer crashed';
    problem('error', fatal);
  });
  page.on('console', (m) => {
    if (m.type() === 'error' || /音轨未能播放|使用备用音效|outputs zeroes/i.test(m.text()))
      problem('error', m.text());
    else if (m.type() === 'warning') problem('warning', m.text());
  });
  page.on('requestfailed', (req) => {
    const error = req.failure()?.errorText;
    if (error !== 'net::ERR_ABORTED') problem('error', req.url() + ' ' + error);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) problem('error', r.url() + ' ' + r.status());
  });
  await page.waitForURL('wugeng://game/index.html');
  await page.waitForSelector('#btn-play:visible');
  assert.ok(/ready hidden/.test(stderr), 'No confirmation of hidden window');
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const origin = await page.evaluate(() => ({
    origin: location.origin,
    qa: typeof window.__game,
    hidden: document.hidden,
    width: innerWidth,
    height: innerHeight,
    canvas: [document.querySelector('canvas').width, document.querySelector('canvas').height],
  }));
  assert.equal(origin.qa, 'undefined');
  assert.equal(origin.origin, 'wugeng://game');
  const original = await readSave();
  assert.equal(original?.totalKills || 0, 0);
  assert.equal(original?.coins || 0, 0);
  summary.env = origin;
  log('boot', { pid: child.pid, ...origin, save: original });
  observer = await page.evaluateHandle(makeObserver);
  while (
    !signal &&
    summary.completedNights < summary.goals.targetNights &&
    (performance.now() - activeStart) / 1000 < softEnd
  ) {
    const run = await bounded(begin(), 75, 'character selection');
    await play(run);
  }
  const both = heroes.every((id) =>
    summary.runs.some((r) => r.hero === id && r.victory && r.valid && r.automatic > 0),
  );
  summary.status = signal
    ? 'interrupted'
    : both && summary.completedNights >= summary.goals.fullNights && !summary.errors.length
      ? 'passed'
      : 'incomplete';
}
for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, () => {
    signal = sig;
    log('signal', { sig });
  });
const watchdog = setTimeout(() => {
  problem('error', maxMinutes + ' minute watchdog');
  summary.status = 'failed';
  save();
  child?.kill('SIGKILL');
  setTimeout(() => process.exit(1), 5000).unref();
}, maxMinutes * 60000);
try {
  await main();
} catch (err) {
  log('driver-failure', {
    windowClosed: page?.isClosed(),
    cdpConnected: browser?.isConnected(),
    desktopExit: child?.exitCode,
    desktopSignal: child?.signalCode,
  });
  summary.status = 'failed';
  problem('error', err.stack || err);
} finally {
  log('cleanup-start');
  closing = true;
  save();
  try {
    if (page && !page.isClosed())
      await bounded(
        page.evaluate(() => window.close()).catch(() => {}),
        3,
        'close page',
      );
    if (browser) await bounded(browser.close(), 4, 'CDP disconnect');
  } catch (err) {
    problem('warning', err);
  }
  for (const sig of [null, 'SIGTERM', 'SIGKILL']) {
    if (!child || child.exitCode !== null || child.signalCode) break;
    if (sig) child.kill(sig);
    await Promise.race([exited, delay(2500)]);
  }
  summary.appExited = !!(child && (child.exitCode !== null || child.signalCode));
  if (summary.appExited || !child?.pid) {
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
    summary.profileRemoved = true;
  } else {
    summary.status = 'failed';
    problem('error', 'Desktop process remained alive');
  }
  clearTimeout(watchdog);
  summary.overall = framesNow(summary.raf);
  log('finish', {
    status: summary.status,
    completedNights: summary.completedNights,
    deaths: summary.deaths,
    errors: summary.errors.length,
    appExited: summary.appExited,
    profileRemoved: summary.profileRemoved,
  });
  save();
  process.exitCode = summary.status === 'passed' ? 0 : 1;
  setTimeout(() => process.exit(process.exitCode), 5000).unref();
}
