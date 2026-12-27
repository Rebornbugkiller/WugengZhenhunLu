// Accelerated smoke run, controls a fresh local development build. No healing,
// edits to gameplay stats, forced loot, or manipulation of the progression clock.
// The 50 ms physics steps match the maximum production integration step.
// node scripts/playthrough.mjs [seed] [--hero talisman_master] [--shots] [--out run.json]
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const { values, positionals } = parseArgs({
  options: { hero: { type: 'string' }, shots: { type: 'boolean' }, out: { type: 'string' } },
  allowPositionals: true,
});
const hero = values.hero ?? 'lin_jiu';
if (!['lin_jiu', 'sword_immortal', 'talisman_master'].includes(hero))
  throw Error('--hero must be lin_jiu, sword_immortal or talisman_master');
const seed = Number(positionals[0]) || 701;
const version = JSON.parse(await readFile('package.json', 'utf8')).version;
const shotPrefix = values.hero ? 'verification/night-' + hero + '-' + seed + '-' : 'verification/night-';
const server = await createServer({
  cacheDir: 'node_modules/.vite-night',
  server: { host: '127.0.0.1', port: 5292, hmr: false, watch: null, open: false },
  logLevel: 'error',
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  let failure;
  page.on('pageerror', (error) => {
    failure ??= error;
  });
  await page.goto(server.resolvedUrls.local[0] + '?qa');
  await page.waitForSelector('#btn-play');
  await page.evaluate((seed) => {
    window.__game.app.ticker.stop();
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  }, seed);
  await page.keyboard.press('Enter');
  if (values.hero) {
    await page.locator('[data-char="' + hero + '"]').click();
    await page.locator('#btn-start-run:enabled').click();
  } else {
    await page.keyboard.press('Enter');
  }
  const started = await page.evaluate(() => ({
    state: window.__game.state,
    hero: window.__game.player.charDef.id,
  }));
  if (started.state !== 'PLAYING' || started.hero !== hero)
    throw Error('Character selection failed: ' + JSON.stringify(started));
  await page.evaluate(async () => {
    const { WEAPONS } = await import('/src/config/weapons.ts');
    const { PASSIVES } = await import('/src/config/passives.ts');
    const g = window.__game;

    g.save.updateAudioSettings({ muted: true });
    g.audio.applySettings(g.save.state.settings);
    const p = g.player;

    // Observe the modal itself. One XP pickup can present multiple choices
    // at the very same game time, while p.level already reflects the last one.
    const stats = {
      levelUps: [],
      checkpoints: [],
      barrageRanks: [],
      peakBarrageCount: 0,
      peakBarrageAtSec: null,
      peakShots: 0,
    };
    window.runStats = stats;
    const gameMs = () => Math.round(g.director.elapsedSec * 1000);
    let lastLevelMs = null;
    const show = g.ui.modals.showLevelUp.bind(g.ui.modals);
    g.ui.modals.showLevelUp = (modal) => {
      const result = show(modal);
      const ms = gameMs();
      stats.levelUps.push({
        level: modal.level,
        atSec: ms / 1000,
        gapSec: lastLevelMs === null ? null : (ms - lastLevelMs) / 1000,
      });
      lastLevelMs = ms;
      return result;
    };
    window.observeStep = () => {
      const atSec = gameMs() / 1000;
      const active = g.weapons.barrageCount ?? 0;
      if (active > stats.peakBarrageCount) {
        stats.peakBarrageCount = active;
        stats.peakBarrageAtSec = atSec;
      }
      // Barrage projectiles are a subset of shots.
      stats.peakShots = Math.max(stats.peakShots, g.weapons.shots.length);
      const rank = g.weapons.barrageStatus?.rank ?? null;
      if (rank && rank !== stats.barrageRanks.at(-1)?.rank) {
        stats.barrageRanks.push({ atSec, rank, level: p.level });
      }
      if (atSec >= 300 * (stats.checkpoints.length + 1)) {
        stats.checkpoints.push({
          atSec,
          level: p.level,
          barrageRank: rank,
          kills: g.enemies.totalRunKills,
          peakBarrageCount: stats.peakBarrageCount,
        });
      }
    };

    const lookup = new Map([...Object.values(WEAPONS), ...Object.values(PASSIVES)].map((w) => [w.name, w]));

    window.move = () => {
      const t = g.director.elapsedSec;
      const items = g.pickups.activePickups;
      const get = (kind, r) => items.find((i) => i.kind === kind && Math.hypot(i.x - p.x, i.y - p.y) < r);
      const target =
        get('chest', 590) ||
        get('banner', 330) ||
        (p.hp < 90 && get('rice', 250)) ||
        get('soul_high', 245) ||
        get('soul_mid', 120);
      const a = t * 0.57;
      const dx = (target?.x ?? Math.cos(a) * 210) - p.x,
        dy = (target?.y ?? Math.sin(a) * 210) - p.y;
      const length = Math.hypot(dx, dy) || 1;
      return { x: dx / length, y: dy / length, facingX: dx / length, facingY: dy / length, moving: true };
    };
    g.input.getMoveVector = window.move;
    const score = (b) => {
      const d = lookup.get(b.querySelector('h3').textContent);
      if (!d) return 1;
      if (d.evolvesWeapon) {
        if (!p.passives.has(d.id) && p.weapons.has(d.evolvesWeapon)) return 16;
        return d.id === 'gourd' ? 9 : 1.2;
      }
      return p.weapons.has(d.id)
        ? 8 + p.weapons.get(d.id)
        : ['soul_bell', 'rice_jar', 'fire_talisman'].includes(d.id)
          ? 7
          : 2;
    };
    window.confirmPick = () => {
      const pick =
        [...document.querySelectorAll('[data-choice]')].sort((a, b) => score(b) - score(a))[0] ??
        document.querySelector('[data-recipe],[data-branch],[data-continue]');
      if (!pick) throw Error('No control for ' + g.state);
      pick.click();
    };
  });
  for (let i = 0; i < 42; i++) {
    const state = await page.evaluate(() => {
      const g = window.__game;
      for (let f = 0; f < 600; f++) {
        if (g.state === 'ENDED') break;
        for (let n = 0; g.state === 'LEVEL_UP' || g.state === 'CHEST'; n++) {
          if (n >= 256) throw Error('Reward loop at ' + g.director.elapsedSec + 's in ' + g.state);
          window.confirmPick();
        }
        if (g.state === 'PAUSED') throw Error('Window lost focus');
        g.tick(0.05);
        window.observeStep();
        if (f % 30 === 0) g.app.render();
      }
      g.app.render();
      const p = g.player;
      return {
        hero: p.charDef.id,
        elapsed: Math.round(g.director.elapsedSec),
        hp: Math.ceil(p.hp),
        level: p.level,
        kills: g.enemies.totalRunKills,
        mode: g.state,
        evolutions: g.save.state.unlockedEvolutions.length,
        boss: g.enemies.getActiveBoss()?.def.id,
        sealed: g.save.state.sealedVictories,
      };
    });
    if (failure) throw failure;
    if (!((i + 1) % 4) || state.mode === 'ENDED') console.log(JSON.stringify(state));
    if (values.shots && ([1, 5, 7, 15, 23, 31, 37].includes(i) || state.mode === 'ENDED')) {
      await page.waitForTimeout(state.mode === 'ENDED' ? 330 : 80);
      await page.screenshot({ path: shotPrefix + state.elapsed + '.jpg', quality: 93 });
    }
    if (state.mode === 'ENDED') break;
  }
  const { levelUps, ...stats } = await page.evaluate(() => {
    const g = window.__game;
    const ending = document.querySelector('#dialog-heading')?.textContent;
    if (g.state !== 'ENDED' || !ending) throw Error('No ending after 1,260 simulation seconds: ' + g.state);
    return {
      ...window.runStats,
      elapsedSec: Math.round(g.director.elapsedSec * 1000) / 1000,
      finalLevel: g.player.level,
      kills: g.enemies.totalRunKills,
      ending,
      victory: g.save.state.victories > 0,
      sealed: g.save.state.sealedVictories > 0,
    };
  });
  const gaps = levelUps.slice(1).map((row) => row.gapSec);
  const positive = gaps.filter((gap) => gap > 0);
  // Count after draining rewards, including every popup queued at a checkpoint.
  let priorCount = 0;
  for (const point of stats.checkpoints) {
    point.levelUpCount = levelUps.filter((row) => row.atSec <= point.atSec).length;
    point.levelUpsIn5Min = point.levelUpCount - priorCount;
    priorCount = point.levelUpCount;
  }
  const summary = {
    version,
    hero,
    seed,
    stepSec: 0.05,
    ...stats,
    levelUpCount: levelUps.length,
    firstLevelUpSec: levelUps[0]?.atSec ?? null,
    firstMinuteCount: levelUps.filter((row) => row.atSec < 60).length,
    minGapSec: gaps.length ? Math.min(...gaps) : null,
    minPositiveGapSec: positive.length ? Math.min(...positive) : null,
    zeroGapCount: gaps.length - positive.length,
    // Counts are cumulative and include simultaneous popups.
    gapsUnderSec: Object.fromEntries(
      [1, 2, 3, 5, 10, 15].map((s) => [s, gaps.filter((gap) => gap < s).length]),
    ),
  };
  if (values.out) {
    await mkdir(dirname(values.out), { recursive: true });
    await writeFile(values.out, JSON.stringify({ ...summary, levelUps }, null, 2) + '\n', 'utf8');
  }
  console.log(JSON.stringify(values.out ? { ...summary, out: values.out } : { ...summary, levelUps }));
  console.log(await page.evaluate(() => document.querySelector('.dialog')?.innerText));
} finally {
  await browser?.close();
  await server.close();
}
