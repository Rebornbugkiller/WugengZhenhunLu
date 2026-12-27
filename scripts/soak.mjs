// Real-time endurance run. Duration counts only the in-game clock, excluding host sleep and menus.
// Game time, RNG, HP, inventory, drops and tick rate
// are untouched. One isolated Chrome profile plays consecutive nights by UI.
// node scripts/soak.mjs --seconds 10800 --out verification/1.1.2/soak-game
// node scripts/soak.mjs --seconds 30 --characters lin_jiu --out .work/soak-check
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';
import { parseArgs } from 'node:util';
import { arch, cpus, platform, release, tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import {
  mkdtempSync,
  rmSync,
  appendFileSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
  existsSync,
} from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const { values } = parseArgs({
  options: {
    seconds: { type: 'string', default: '7500' },
    width: { type: 'string', default: '1920' },
    nights: { type: 'string' },
    'extra-seconds': { type: 'string', default: '1800' },
    characters: { type: 'string', default: 'sword_immortal,talisman_master' },
    'no-temple': { type: 'boolean', default: false },
    out: { type: 'string', default: 'verification/1.1.2/soak-game' },
  },
});
const seconds = Number(values.seconds);
const width = Number(values.width);
if (![1280, 1600, 1920].includes(width)) throw Error('--width must be 1280, 1600, or 1920');
const nights = Number(values.nights ?? Math.min(6, Math.floor(seconds / 1200)));
const grace = nights ? Number(values['extra-seconds']) : 0;
const characters = values.characters.split(',').map((s) => s.trim());
if (
  !Number.isInteger(seconds) ||
  seconds < 1 ||
  seconds > 86400 ||
  !Number.isInteger(nights) ||
  nights < 0 ||
  !Number.isInteger(grace) ||
  grace < 0 ||
  grace > 1800 ||
  characters.some((id) => !/^[a-z0-9_]+$/.test(id))
)
  throw Error('Invalid duration, night count, or character list');
const out = resolve(values.out);
mkdirSync(out, { recursive: true });
const logPath = join(out, 'events.jsonl');
if (existsSync(logPath)) throw Error('Choose a fresh --out directory to preserve the previous run: ' + out);
writeFileSync(logPath, '', { flag: 'wx' });
const round = (n) => Math.round(n * 1000) / 1000;
let start, browser, server, stop, fatal, staging;
const wall = () => (start ? (Date.now() - start) / 1000 : 0);
const summary = {
  version: JSON.parse(readFileSync('package.json', 'utf8')).version,
  environment: [platform(), release(), arch(), cpus()[0].model],
  status: 'starting',
  headless: true,
  client: 'Static production build with test-only access to game and config',
  navigations: 0,
  speed: 1,
  muted: true,
  freshProfile: true,
  goal: {
    clock: 'in-game combat time',
    seconds,
    nights,
    graceSeconds: grace,
    characters,
    temple: !values['no-temple'],
  },
  sampleSeconds: 10,
  fpsBasis: 'Post-render frame intervals while the game clock advances',
  runs: [],
  nights: 0,
  deaths: 0,
  restarts: 0,
  pauses: 0,
  levelUps: 0,
  chests: 0,
  evolutions: 0,
  peakEnemies: 0,
  peakShots: 0,
  peakBarrage: 0,
  peakHeapMiB: 0,
  screenshots: [],
  errorCount: 0,
  errors: [],
  warningCount: 0,
};
function log(type, data = {}) {
  const row = { time: new Date().toISOString(), wallSec: round(wall()), type, ...data };
  appendFileSync(logPath, JSON.stringify(row) + '\n');
  if (['start', 'end', 'error', 'finish', 'extending'].includes(type)) console.log(JSON.stringify(row));
}
function error(message) {
  const text = String(message).slice(0, 1200);
  summary.errorCount++;
  if (summary.errors.length < 15) {
    summary.errors.push(text);
    log('error', { message: text });
  }
}
function meter() {
  const bins = new Uint32Array(501);
  let frames = 0,
    totalMs = 0,
    maxMs = 0,
    slow = 0,
    long = 0;
  return {
    peaks: { peakEnemies: 0, peakShots: 0, peakBarrage: 0 },
    add(ms) {
      bins[Math.min(500, Math.round(ms))]++;
      frames++;
      totalMs += ms;
      maxMs = Math.max(maxMs, ms);
      if (ms > 50) slow++;
      if (ms > 250) long++;
    },
    read() {
      const rank = (q) => {
        let left = Math.ceil(frames * q);
        for (let i = 0; i < bins.length; i++) if ((left -= bins[i]) <= 0) return i;
      };
      return {
        frames,
        activeSec: round(totalMs / 1000),
        fps: totalMs ? round((1000 * frames) / totalMs) : null,
        p95ms: rank(0.95),
        p99ms: rank(0.99),
        maxMs: round(maxMs),
        over50ms: slow,
        over250ms: long,
      };
    },
  };
}
const overall = meter();
const runFile = promisify(execFile);
let tracked = new Map();
async function logProcesses(reason) {
  if (platform() !== 'darwin' || !tracked.size) return;
  try {
    const { stdout } = await runFile('/bin/ps', ['-p', [...tracked.keys()].join(','), '-o', 'pid=,rss=,pcpu='], {
      timeout: 6000,
    });
    const processes = stdout
      .trim()
      .split('\n')
      .map((line) => {
        const [pid, rss, cpu] = line.trim().split(/\s+/).map(Number);
        return { type: tracked.get(pid), rssMiB: round(rss / 1024), cpu };
      });
    const swap = await runFile('/usr/sbin/sysctl', ['-n', 'vm.swapusage'], { timeout: 6000 });
    log('processes', { reason, processes, systemSwap: swap.stdout.trim() });
  } catch (err) {
    log('diagnostics-unavailable', { reason, message: err.message });
  }
}
function saveSummary() {
  summary.updatedAt = new Date().toISOString();
  summary.wallSec = round(wall());
  summary.frames = overall.read();
  const tmp = join(out, 'summary.tmp');
  writeFileSync(tmp, JSON.stringify(summary, null, 2) + '\n');
  renameSync(tmp, join(out, 'summary.json'));
}
async function bounded(promise, name, timeout = 60000) {
  let timer, warning;
  try {
    if (timeout > 15000)
      warning = setTimeout(() => {
        log('slow-response', { operation: name });
        void logProcesses(name);
      }, 15000);
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error(name + ' timed out')), timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    clearTimeout(warning);
  }
}

// Runs inside the page. The controller generates the same WASD events as
// manual input. There is no direct replacement of the game loop or input API.
async function install({ roster, temple }) {
  const g = window.__game;
  const { WEAPONS, PASSIVES, TOTAL_SURVIVAL_SECONDS, CHARACTERS } = window.__soakData;
  for (const id of roster) if (!CHARACTERS[id]) throw Error('Unknown character ' + id);
  if (TOTAL_SURVIVAL_SECONDS !== 1200) throw Error('Expected a 20 minute game');
  const gear = new Map([...Object.values(WEAPONS), ...Object.values(PASSIVES)].map((v) => [v.name, v]));
  const $ = (selector) => document.querySelector(selector);
  const press = (selector) => {
    const button = $(selector);
    if (!button || button.disabled) throw Error('Unavailable control ' + selector + ' in ' + g.state);
    button.click();
  };
  let held = '',
    previous = 0,
    previousTime = 0,
    round = 0,
    lastDir = '',
    problem;
  const events = [],
    intervals = [];
  const note = (type, detail = {}) => events.push({ type, at: +g.director.elapsedSec.toFixed(2), ...detail });
  const p = g.player,
    enemies = g.enemies;
  const keys = (next) => {
    for (const [prior, now, type] of [
      [held, next, 'keyup'],
      [next, held, 'keydown'],
    ]) {
      for (const letter of prior)
        if (!now.includes(letter)) {
          window.dispatchEvent(
            new KeyboardEvent(type, {
              key: letter.toLowerCase(),
              code: 'Key' + letter,
              cancelable: true,
              bubbles: true,
            }),
          );
        }
    }
    held = next;
  };
  const directions = ['D', 'DS', 'S', 'SA', 'A', 'AW', 'W', 'WD'].map((key, i) => ({
    key,
    dx: Math.cos((i * Math.PI) / 4),
    dy: Math.sin((i * Math.PI) / 4),
  }));
  const distance = (item) => Math.hypot(item.x - p.x, item.y - p.y);
  function move() {
    // Orbit the courtyard, collect valuable supplies and retreat from danger
    // using eight ordinary directions and the visible telegraphs.
    const a = Math.atan2(p.y, p.x) + 0.66;
    let tx = Math.cos(a) * 215,
      ty = Math.sin(a) * 215,
      best = 0;
    for (const item of g.pickups.activePickups) {
      if (item.magnetized) continue;
      const range =
        item.kind === 'chest'
          ? 590
          : item.kind === 'banner'
            ? 330
            : item.kind === 'rice' && p.hp < p.stats.maxHp * 0.8
              ? 330
              : item.kind === 'soul_high'
                ? 245
                : item.kind === 'soul_mid'
                  ? 150
                  : 0;
      if (!range) continue;
      const score = range - distance(item);
      if (score > best) {
        best = score;
        tx = item.x;
        ty = item.y;
      }
    }
    const near = enemies.activeEnemies.filter((e) => e.active && !e.airborne && distance(e) < 160);
    const target = Math.hypot(tx - p.x, ty - p.y) || 1;
    let winner = '',
      max = -Infinity;
    for (const { key, dx, dy } of directions) {
      let score = ((tx - p.x) * dx + (ty - p.y) * dy) / target + (key === lastDir ? 0.12 : 0);
      for (const horizon of [0.16, 0.4]) {
        const x = p.x + dx * p.stats.moveSpeed * horizon,
          y = p.y + dy * p.stats.moveSpeed * horizon;
        const free = g.infiniteMap.resolveObstaclePush(x, y, p.radius);
        if (Math.hypot(x - free.x, y - free.y) > 2) score -= 3;
        for (const e of near) {
          const gap = Math.hypot(x - e.x, y - e.y) - e.radius - p.radius;
          if (gap < 33) score -= (33 - gap) ** 2 / 460;
        }
        for (const b of enemies.bullets) {
          if (Math.hypot(x - b.x - b.vx * horizon, y - b.y - b.vy * horizon) < 26) score -= 2;
        }
        for (const pool of enemies.puddles) if (Math.hypot(x - pool.x, y - pool.y) < pool.radius + 15) score -= 2;
        for (const h of enemies.threats.active) {
          if (h.kind === 'ambush') continue;
          if (h.kind === 'leap') {
            score -= Math.max(0, h.radius + 22 - Math.hypot(x - h.x, y - h.y)) / 16;
          } else {
            const t = Math.max(0, Math.min(1, (h.timer + horizon - h.warning) / h.duration));
            const across = Math.abs((y - h.y) * h.dx - (x - h.x) * h.dy - h.sweep * t);
            const along = Math.abs((x - h.x) * h.dx + (y - h.y) * h.dy);
            if (along < h.halfLength + 20) score -= Math.max(0, h.width / 2 + 30 - across) / 7;
          }
        }
      }
      if (score > max) {
        winner = key;
        max = score;
      }
    }
    keys(winner);
    lastDir = winner;
  }
  function rate(card) {
    const name = card.querySelector('h3')?.textContent.trim();
    const item = gear.get(name);
    if (!item) return name?.includes('糯米') && p.hp < p.stats.maxHp ? 24 : 0;
    if (item.evolvesWeapon) {
      if (!p.passives.has(item.id) && p.weapons.has(item.evolvesWeapon)) return 23;
      return { gourd: 13, jade: 10, seal: 9, cinnabar: 9, coins: 8, compass: 6 }[item.id] ?? 2;
    }
    if (p.weapons.has(item.id)) return 13 + p.weapons.get(item.id);
    return ['soul_bell', 'rice_jar', 'fire_talisman', 'coin_sword', 'peach_sword'].includes(item.id) ? 12 : 5;
  }
  function choose() {
    if (g.state === 'PLAYING') return move();
    keys('');
    if (g.state === 'PAUSED') {
      press('[data-resume]');
      note('resume');
    } else if (g.state === 'LEVEL_UP' || g.state === 'CHEST') {
      const choices = [...document.querySelectorAll('[data-choice]:enabled')];
      const branches = [...document.querySelectorAll('[data-branch]:enabled')];
      const button =
        choices.sort((a, b) => rate(b) - rate(a))[0] ??
        $('[data-recipe]:enabled') ??
        branches[Math.floor((round - 1) / 2) % 2] ??
        branches[0] ??
        $('[data-continue]:enabled');
      if (!button) throw Error('No reward control in ' + g.state);
      const action = button.matches('[data-choice]')
        ? 'levelUp'
        : button.matches('[data-recipe]')
          ? 'recipe'
          : button.matches('[data-branch]')
            ? 'evolution'
            : 'chest';
      note(action, {
        selected: button.querySelector('h3')?.textContent.trim() || $('#dialog-heading')?.textContent,
      });
      button.click();
    }
  }
  setInterval(() => {
    if (problem) return;
    try {
      choose();
    } catch (err) {
      problem = err.message;
    }
  }, 140);
  g.app.canvas.addEventListener('webglcontextlost', () => {
    problem = 'WebGL context lost';
  });
  let peakEnemies = 0,
    peakShots = 0,
    peakBarrage = 0;
  // Pixi renders at priority -25. No synthetic frames or forced GC.
  g.app.ticker.add(
    () => {
      const now = performance.now(),
        elapsed = g.director.elapsedSec;
      if (previous && elapsed > previousTime) {
        const ms = now - previous;
        intervals.push(ms);
        if (ms > 250) note('stall', { ms: Math.round(ms) });
      }
      previous = now;
      previousTime = elapsed;
      peakEnemies = Math.max(peakEnemies, enemies.activeEnemies.length);
      peakShots = Math.max(peakShots, g.weapons.shots?.length ?? 0);
      peakBarrage = Math.max(peakBarrage, g.weapons.barrageCount ?? 0);
    },
    undefined,
    -100,
  );

  window.__soak = {
    start(id) {
      if (g.state === 'ENDED') {
        press('.dialog [data-back]');
        if (temple && $('#btn-temple')) {
          press('#btn-temple');
          for (let pass = 0; pass < 5; pass++) {
            for (const perk of [
              'armor',
              'regen',
              'haste',
              'might',
              'amount',
              'vitality',
              'magnet',
              'area',
              'agility',
            ]) {
              const button = $('[data-buy="' + perk + '"]:enabled');
              if (button) button.click();
            }
          }
          press('.menu-screen [data-back]');
        }
      }
      if (g.state !== 'MENU') throw Error('Unexpected start screen: ' + g.state);
      press('#btn-play');
      press('[data-char="' + id + '"]');
      press('#btn-start-run');
      if (g.state !== 'PLAYING' || p.charDef.id !== id || g.director.elapsedSec !== 0) {
        throw Error('Run did not start cleanly: ' + id);
      }
      round++;
      previous = performance.now();
      previousTime = 0;
      held = lastDir = '';
      return { character: id, upgrades: g.save.state.upgrades, balance: g.save.state.coins };
    },
    poll() {
      if (problem) throw Error(problem);
      const result = {
        state: g.state,
        character: p.charDef.id,
        elapsed: +g.director.elapsedSec.toFixed(3),
        watch: g.director.currentWatch,
        hp: p.hp,
        level: p.level,
        kills: enemies.totalRunKills,
        boss: enemies.getActiveBoss()?.def.id ?? null,
        enemyCount: enemies.activeEnemies.length,
        shots: g.weapons.shots?.length ?? 0,
        barrage: g.weapons.barrageCount ?? null,
        enemyBullets: enemies.bullets.length,
        drops: g.pickups.activePickups.length,
        weapons: Object.fromEntries(p.weapons),
        passives: Object.fromEntries(p.passives),
        paused: document.hidden || !document.hasFocus(),
        victories: g.save.state.victories,
        ending: g.state === 'ENDED' ? $('#dialog-heading')?.textContent : undefined,
        finalBlow: $('.last-blow')?.textContent,
        events: events.splice(0),
        intervals: intervals.splice(0),
        peakEnemies,
        peakShots,
        peakBarrage,
      };
      peakEnemies = peakBarrage = peakShots = 0;
      return result;
    },
  };
  const gl = g.app.renderer.gl;
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  return {
    gpu: gl?.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
    canvas: [g.app.canvas.width, g.app.canvas.height],
    barrageCounter: typeof g.weapons.barrageCount === 'number',
  };
}

for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'])
  process.on(signal, () => {
    stop = signal;
  });
const watchdog = setTimeout(() => {
  fatal = 'No controller progress for 120s';
  void browser?.close().catch(() => {});
}, 120000);
try {
  saveSummary();
  // Create a temporary QA build. No dev client, hot reload, or change to dist.
  staging = mkdtempSync(join(tmpdir(), 'ghost-qa-'));
  await build({
    logLevel: 'error',
    plugins: [
      {
        name: 'qa-game-access',
        enforce: 'pre',
        transform(code, id) {
          if (!id.endsWith('/src/main.ts')) return;
          const gate = 'import.meta.env.DEV && new URLSearchParams';
          if (!code.includes(gate)) throw Error('QA gate not found');
          return (
            code.replace(gate, 'new URLSearchParams') +
            `
          import { WEAPONS } from './config/weapons';
          import { PASSIVES } from './config/passives';
          import { TOTAL_SURVIVAL_SECONDS } from './config/timeline';
          import { CHARACTERS } from './config/characters';
          window.__soakData = { WEAPONS, PASSIVES, TOTAL_SURVIVAL_SECONDS, CHARACTERS };`
          );
        },
      },
    ],
    build: { outDir: staging, emptyOutDir: true },
  });
  server = await preview({
    logLevel: 'error',
    build: { outDir: staging },
    preview: { host: '127.0.0.1', port: 5299, open: false },
  });
  const url = new URL('?qa', server.resolvedUrls.local[0]);
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    headless: true,
    handleSIGINT: false,
    handleSIGTERM: false,
    handleSIGHUP: false,
    args: [
      '--mute-audio',
      '--enable-precise-memory-info',
      '--disable-backgrounding-occluded-windows',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
    ],
  });
  const page = await browser.newPage({ viewport: { width, height: (width * 9) / 16 }, deviceScaleFactor: 1 });
  page.on('framenavigated', (frame) => {
    if (frame !== page.mainFrame()) return;
    log('navigation', { url: frame.url(), count: ++summary.navigations });
    if (summary.navigations > 1) fatal = 'Unexpected top-level navigation';
  });
  page.on('request', (r) => {
    if (r.isNavigationRequest()) log('navigation-request', { url: r.url() });
  });
  page.on('websocket', (ws) => log('socket', { url: ws.url() }));
  page.on('close', () => log('page-closed'));
  await page.addInitScript(() => {
    function record(event) {
      console.log(
        '[qa-page]' +
          JSON.stringify({
            event,
            timeOrigin: performance.timeOrigin,
            navigation: performance.getEntriesByType('navigation')[0]?.type,
            discarded: document.wasDiscarded,
            visibility: document.visibilityState,
          }),
      );
    }
    for (const key of [
      'load',
      'pagehide',
      'visibilitychange',
      'webglcontextlost',
      'webglcontextrestored',
      'beforeunload',
    ]) {
      window.addEventListener(key, () => record(key), true);
    }
    record('init');
  });
  page.on('pageerror', (err) => {
    fatal = err.message;
  });
  page.on('crash', () => {
    fatal = 'Chrome page crashed';
    log('page-crash');
  });
  page.on('console', (msg) => {
    if (msg.text().startsWith('[qa-page]')) log('document', { message: msg.text().slice(9, 500) });
    if (msg.type() === 'error') error(msg.text());
    if (msg.type() === 'warning' && ++summary.warningCount <= 10)
      log('warning', { message: msg.text().slice(0, 500) });
  });
  page.on('response', (r) => {
    if (r.status() >= 400) error(r.status() + ' ' + r.url());
  });
  await page.route('**/*', (route) =>
    route
      .request()
      .url()
      .startsWith(url.origin + '/')
      ? route.continue()
      : route.abort(),
  );
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#btn-play');
  await page.keyboard.press('Shift');
  const cdp = await page.context().newCDPSession(page);
  const host = await browser.newBrowserCDPSession();
  const info = await host.send('SystemInfo.getProcessInfo');
  tracked = new Map(info.processInfo.map(({ type, id }) => [id, type]));
  tracked.set(process.pid, 'controller');
  await logProcesses('boot');
  summary.chrome = browser.version();
  Object.assign(
    summary,
    await bounded(page.evaluate(install, { roster: characters, temple: !values['no-temple'] }), 'QA hooks'),
  );
  const controller = await page.evaluateHandle(() => window.__soak);
  let gameMeter, sampleMeter, lastSample, lastProgress, lastGame, gameStart;
  async function begin() {
    const character = characters[summary.runs.length % characters.length];
    const data = await bounded(
      controller.evaluate((qa, id) => qa.start(id), character),
      'start',
    );
    start ??= Date.now();
    summary.startedAt ??= new Date(start).toISOString();
    summary.status = 'running';
    summary.restarts = summary.runs.length;
    gameStart = lastProgress = lastSample = wall();
    lastGame = 0;
    gameMeter = meter();
    sampleMeter = meter();
    summary.current = { run: summary.runs.length + 1, ...data };
    log('start', summary.current);
    saveSummary();
  }
  await begin();
  let extending = false,
    lastConsole = -60;
  while (!stop) {
    await delay(1000);
    if (fatal) throw Error(fatal);
    const { intervals, events, ...state } = await bounded(
      controller.evaluate((qa) => qa.poll()),
      'heartbeat',
    );
    watchdog.refresh();
    const run = summary.runs.length + 1;
    const now = wall();
    if (now - lastProgress > 5)
      log('watchdog-gap', { gap: round(now - lastProgress), state: state.state, elapsed: state.elapsed });
    if (state.paused || state.state === 'PAUSED') await bounded(page.bringToFront(), 'refocus');
    if (state.elapsed > lastGame) lastProgress = now;
    if (state.elapsed < lastGame) throw Error('Game clock regressed within the same run');
    lastGame = state.elapsed;
    if (now - lastProgress > 25) throw Error('Clock stalled for 25s in ' + state.state);
    for (const dt of intervals) {
      overall.add(dt);
      gameMeter.add(dt);
      sampleMeter.add(dt);
    }
    for (const { type, ...detail } of events) {
      if (type === 'resume') summary.pauses++;
      if (['levelUp', 'chest', 'evolution'].includes(type)) summary[type + 's']++;
      log(type, { run, ...detail });
    }
    for (const key of Object.keys(sampleMeter.peaks)) {
      summary[key] = Math.max(summary[key], state[key]);
      gameMeter.peaks[key] = Math.max(gameMeter.peaks[key], state[key]);
      sampleMeter.peaks[key] = Math.max(sampleMeter.peaks[key], state[key]);
    }
    const ended = state.state === 'ENDED';
    if (ended) {
      const won = state.elapsed === 1200 && state.victories === summary.nights + 1;
      if (won) summary.nights++;
      else if (state.hp <= 0 && state.elapsed < 1200) summary.deaths++;
      else throw Error('Inconsistent end state ' + JSON.stringify(state));
      const result = {
        run,
        character: state.character,
        won,
        ending: state.ending,
        finalBlow: state.finalBlow,
        seconds: state.elapsed,
        runWallSec: round(now - gameStart),
        kills: state.kills,
        level: state.level,
        ...gameMeter.peaks,
        weapons: state.weapons,
        passives: state.passives,
        frames: gameMeter.read(),
      };
      summary.runs.push(result);
      log('end', result);
    }
    // Do not count suspended laptops, level-up screens or the settlement screen as play.
    const played = summary.runs.reduce((sum, r) => sum + r.seconds, 0) + (ended ? 0 : state.elapsed);
    // At exactly 20:00 the win has been saved, but the result title is
    // only available after the 4.2-second dawn transition.
    const durationMet = played >= seconds && (summary.nights >= nights || played >= seconds + grace);
    const done = durationMet && state.state !== 'DAWN_SWEEP';
    if (played >= seconds && !durationMet && !extending) {
      extending = true;
      log('extending', {
        nights: summary.nights,
        goal: nights,
        remainingSec: Math.round(seconds + grace - played),
      });
    }
    if (now - lastSample >= 10 || ended || done || stop) {
      if (now - lastConsole >= 60 || ended || done) await logProcesses('sample');
      const heap = await bounded(cdp.send('Runtime.getHeapUsage'), 'heap sample');
      const heapMiB = round(heap.usedSize / 1048576);
      summary.initialHeapMiB ??= heapMiB;
      summary.peakHeapMiB = Math.max(summary.peakHeapMiB, heapMiB);
      summary.current = { run, ...state, ...sampleMeter.peaks, heapMiB, frames: sampleMeter.read() };
      summary.simulatedSeconds = round(played);
      summary.kills = summary.runs.reduce((sum, r) => sum + r.kills, 0) + (ended ? 0 : state.kills);
      log('sample', summary.current);
      if (now - lastConsole >= 60) {
        console.log(
          'run',
          run,
          state.character,
          state.state,
          state.elapsed,
          's',
          state.hp,
          'HP',
          heapMiB,
          'MiB',
          summary.current.frames.fps,
          'FPS',
        );
        lastConsole = now;
      }
      lastSample = now;
      sampleMeter = meter();
      saveSummary();
    }
    const scene = ended
      ? state.hp > 0
        ? 'victory'
        : 'death'
      : state.elapsed > 1090
        ? 'late'
        : state.elapsed > 7
          ? 'early'
          : null;
    const shot = state.character + '-' + scene + '.jpg';
    if (scene && !summary.screenshots.includes(shot) && summary.screenshots.length < 10) {
      await page.screenshot({ path: join(out, shot), type: 'jpeg', quality: 88, timeout: 8000 });
      summary.screenshots.push(shot);
      log('screenshot', { run, shot });
    }
    if (done || stop) break;
    if (ended) await begin();
  }
  if (fatal) throw Error(fatal);
  if (!stop && summary.simulatedSeconds < seconds) error('Active combat duration below goal');
  if (!stop && summary.nights < nights) error('Night goal unmet at maximum extension');
  if (!stop && !overall.read().frames) error('No playing frames sampled');
  summary.status = stop ? 'interrupted' : summary.errorCount ? 'failed' : 'passed';
  if (stop) summary.signal = stop;
} catch (err) {
  error(fatal || err.message);
  summary.status = 'failed';
  saveSummary();
  await logProcesses('failed');
} finally {
  clearTimeout(watchdog);
  // Do not keep the process alive for this timer. It only fires if a broken
  // browser or preview-server shutdown leaks a handle after the cleanup deadline.
  setTimeout(() => process.exit(1), 20000).unref();
  // Keep the server available until the browser closes.
  for (const resource of [browser, server]) {
    if (!resource) continue;
    await bounded(resource.close(), 'cleanup', 9000).catch((err) => {
      error(err.message);
      summary.status = 'failed';
    });
  }
  if (staging) rmSync(staging, { recursive: true, force: true });
  summary.passed = summary.status === 'passed';
  process.exitCode = summary.passed ? 0 : 1;
  log('finish', { status: summary.status, nights: summary.nights, deaths: summary.deaths, output: out });
  saveSummary();
}
