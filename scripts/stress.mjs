// Run from the project root: node scripts/stress.mjs [--hero sword_immortal] [--seconds 60] [--url http://127.0.0.1:5173/]
// With no URL the harness starts its own localhost Vite server. Playwright creates an
// ephemeral profile, so a QA run can never write to the player's desktop save.
// CHROME_PATH may specify a different locally installed Chromium browser.
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { cpus, release, platform, arch } from 'node:os';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const { values } = parseArgs({ options: {
  hero: { type: 'string', default: 'lin_jiu' },
  seconds: { type: 'string', default: '60' },
  'wait-assets': { type: 'string', default: '0' },
  screenshot: { type: 'string' },
  url: { type: 'string' }, out: { type: 'string' },
  headed: { type: 'boolean', default: false },
} });
const duration = Number(values.seconds);
if (!['lin_jiu', 'sword_immortal', 'talisman_master'].includes(values.hero))
  throw Error('--hero must be lin_jiu, sword_immortal or talisman_master');
if (!(duration > 0 && duration <= 60)) throw Error('--seconds must be between 0 and 60');
let server;
let browser;
try {
  const wait = Number(values['wait-assets']);
  if (wait > 0) {
    const deadline = Date.now() + wait * 1000;
    const sheets = ['tiles', 'scenery', 'heroes1', 'heroes2', 'heroes3', 'portraits2', 'ghosts1', 'ghosts2',
      'kings', 'gear', 'alchemy', 'relics', 'gate', 'logo', 'portraits'];
    const pending = new Set(sheets);
    while (pending.size) {
      for (const name of pending) {
        const path = 'public/paint/' + name + '.png';
        if (await stat(path).then(s => s.size > 0, () => false)) pending.delete(name);
      }
      if (Date.now() >= deadline && pending.size) throw Error('Missing art: ' + [...pending].join(', '));
      await delay(pending.size ? 2000 : 1000);
    }
  }
  if (!values.url) {
    server = await createServer({
      cacheDir: 'node_modules/.vite-stress',
      server: { host: '127.0.0.1', port: 5188, hmr: false, watch: null, open: false },
      logLevel: 'error',
    });
    await server.listen();
  }
  const url = new URL(values.url ?? server.resolvedUrls.local[0]);
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw Error('Only a local Vite development server is supported');
  }
  url.searchParams.set('qa', '');
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    headless: !values.headed,
    args: ['--mute-audio'],
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__game?.app?.ticker || document.querySelector('#boot button')),
    undefined, { timeout: 60000 });
  if (await page.locator('#boot button').count()) throw Error('Game did not finish booting. Check local assets and WebGL.');
  await page.keyboard.press('Shift'); // unlock in-game audio using a real gesture
  console.error('Warming renderer for 5s, then sampling ' + duration + 's at 1920×1080');
  const measurements = await page.evaluate(async ({ seconds, hero }) => {
    const game = window.__game;
    const { WEAPONS } = await import('/src/config/weapons.ts');
    const { PASSIVES } = await import('/src/config/passives.ts');
    const { TIMED_EVENTS } = await import('/src/config/timeline.ts');
    await game.startRun(hero);
    const { app, player, enemies, director, input, save, atmosphere } = game;
    if (player.charDef.id !== hero) throw Error('Wrong hero loaded: ' + player.charDef.id);
    const gl = app.renderer.gl;
    const extension = gl?.getExtension('WEBGL_debug_renderer_info');
    const gpu = gl?.getParameter(extension?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) ?? app.renderer.constructor.name;

    // This synthetic stress case trades progression for a constant workload.
    // The normal AI, physics, damage, drops, audio, UI, VFX and renderer run.
    player.level = 70;
    player.xpToNext = 1e9;
    for (const target of ['crimson_sword', 'thunder_law', 'nine_palace_bell',
                          'heaven_mirror', 'myriad_coin_sword', 'samadhi_lotus']) {
      const from = WEAPONS[target].evolvesFrom;
      const passive = WEAPONS[from].requiredPassive;
      for (let i = player.weapons.get(from) || 0; i < WEAPONS[from].levels.length; i++) {
        player.addOrUpgradeWeapon(from, save);
      }
      for (let i = 0; i < PASSIVES[passive].maxLevel; i++) player.addOrUpgradePassive(passive, save);
      player.evolveWeapon(from, target, save);
    }
    if (player.weapons.size !== 6 || player.weaponOrder.some(id => !WEAPONS[id].isEvolved)) throw Error('loadout failed');
    director.elapsedSec = 1120;
    director.currentWatch = 5;
    director.nextEvent = TIMED_EVENTS.length;
    atmosphere.setWatch(5);
    const boss = enemies.spawnEnemy('boss_drought_demon', -440, 20);
    boss.hp = boss.maxHp = 1e9;
    let seed = 785;
    const rng = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const ids = ['headless_soldier', 'weeping_bride', 'iron_corpse', 'paper_boy', 'ghost_lantern', 'iron_corpse'];
    const replenish = () => {
      let count = 0;
      for (const e of enemies.activeEnemies) if (e.active && !e.def.isBoss) count++;
      for (let i = count; i < 750; i++) {
        const a = rng() * Math.PI * 2;
        const d = Math.sqrt(0.19 + rng() * 0.81);
        const id = ids[Math.floor(rng() * ids.length)];
        enemies.spawnEnemy(id, player.x + Math.cos(a) * 580 * d, player.y + Math.sin(a) * 340 * d, 2.1);
      }
    };
    // Walking a circle keeps the scenery moving and exercises collisions.
    input.getMoveVector = () => {
      const angle = (director.elapsedSec - 1120) * 1.12;
      const x = Math.cos(angle), y = Math.sin(angle);
      return { x, y, facingX: x, facingY: y, moving: true };
    };
    replenish();
    const samples = [], elapsedIntervals = [];
    let first = 0, previous = 0, startSim = 0, low = Infinity, high = 0, visible = 0;
    let preMin = Infinity, preMax = 0;
    let peakBarrageCount = 0, barrageSum = 0;
    const warmup = performance.now() + 5000;
    let killBaseline = 0;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('No continuous sample obtained')), (seconds + 35) * 1000);
      app.ticker.add(() => {
        player.hp = player.stats.maxHp;
        let count = 0;
        for (const e of enemies.activeEnemies) if (e.active && !e.def.isBoss) count++;
        preMin = Math.min(preMin, count);
        preMax = Math.max(preMax, count);
      }, undefined, 100);
      // Top up between combat and render so even a screen-clearing bell cannot
      // introduce an artificially light frame. This is separate from game RNG.
      app.ticker.add(replenish, undefined, -10);
      // Pixi's renderer uses priority -25. Sample after it has submitted a full frame.
      app.ticker.add(ticker => {
        if (game.state !== 'PLAYING' || !boss.active || document.hidden || player.weapons.size !== 6) {
          reject(Error('Unexpected pause, loss, hidden page or change in loadout: ' + game.state));
          return;
        }
        const now = performance.now();
        if (now < warmup) return;
        if (!first) {
          first = previous = now;
          startSim = director.elapsedSec;
          killBaseline = enemies.totalRunKills;
          return;
        }
        const flying = game.weapons.barrageCount;
        if (!Number.isInteger(flying) || flying < 0) {
          reject(Error('Invalid in-flight barrage count: ' + flying));
          return;
        }
        peakBarrageCount = Math.max(peakBarrageCount, flying);
        barrageSum += flying;
        samples.push(now - previous);
        elapsedIntervals.push(ticker.elapsedMS);
        previous = now;
        let active = 0;
        for (const e of enemies.activeEnemies) {
          if (e.active && !e.def.isBoss) { active++; if (e.sprite.visible) visible++; }
        }
        low = Math.min(low, active);
        high = Math.max(high, active);
        const wall = (now - first) / 1000;
        if (wall < seconds) return;
        clearTimeout(timeout);
        const sorted = [...samples].sort((a,b) => a-b);
        elapsedIntervals.sort((a,b) => a-b);
        const quantile = (p, arr = sorted) => arr[Math.ceil(arr.length * p) - 1];
        const simulation = director.elapsedSec - startSim;
        const good = samples.filter(x => x <= 33.3).length / samples.length;
        const round = x => +x.toFixed(3);
        resolve({
          gpu,
          canvas: [app.canvas.width, app.canvas.height],
          hero: player.charDef.id,
          peakBarrageCount,
          meanBarrageCount: round(barrageSum / samples.length),
          weapons: player.weaponOrder,
          wave: director.currentWatch,
          boss: boss.def.id,
          normalEnemiesBeforeUpdate: [preMin, preMax],
          normalEnemiesAfterUpdate: [low, high],
          meanVisibleAfterUpdate: round(visible / samples.length),
          kills: enemies.totalRunKills - killBaseline,
          frames: samples.length,
          wallSeconds: round(wall),
          simulatedSeconds: round(simulation),
          driftSeconds: round(Math.abs(simulation - wall)),
          fps: round(samples.length / wall),
          frameSubmitIntervalsMs: {
            p50: round(quantile(.5)), p95: round(quantile(.95)),
            p99: round(quantile(.99)), max: round(sorted.at(-1)),
          },
          p99AnimationFrameIntervalMs: round(quantile(.99, elapsedIntervals)),
          within33_3msPercent: round(good * 100),
          meetsThresholds: good >= .99 && preMin >= 750 && low >= 750 && Math.abs(simulation - wall) < 1 &&
            app.canvas.width === 1920 && app.canvas.height === 1080 && director.currentWatch === 5,
        });
      }, undefined, -100);
    });
  }, { seconds: duration, hero: values.hero });
  if (values.screenshot) await page.screenshot({ path: values.screenshot });
  const report = {
    date: new Date().toISOString(),
    gameVersion: JSON.parse(await readFile('package.json', 'utf8')).version,
    environment: [platform(), release(), arch(), cpus()[0].model],
    chromeVersion: browser.version(),
    headless: !values.headed,
    mode: duration === 60 ? 'stress' : 'smoke',
    ...measurements,
    errors,
    passed: duration === 60 && measurements.meetsThresholds && !errors.length,
  };
  const json = JSON.stringify(report, null, 2);
  if (values.out) await writeFile(values.out, json + '\n', 'utf8');
  console.log(json);
  if (errors.length || (duration === 60 && !report.passed)) process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
}
