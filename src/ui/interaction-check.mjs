// Integration test with isolated browser profiles and synthetic rewards. Run from repo root.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdir } from 'node:fs/promises';
const server = await createServer({
  cacheDir: 'node_modules/.vite-interaction',
  server: { host: '127.0.0.1', port: 5297, open: false, watch: null, hmr: false },
  logLevel: 'error',
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const output = process.argv[2];
if (output) await mkdir(output, { recursive: true });
try {
  for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
    [1440, 900],
    [2560, 1440],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: width === 1440 ? 'reduce' : 'no-preference',
    });
    const errors = [];
    page.on('pageerror', (err) => {
      errors.push(err.message);
      console.error(err.message);
    });
    const key = (k) => page.keyboard.press(k);
    const check = async (name) => {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((i) => i.decode()));
      });
      if (output && width === 1280) {
        await page.waitForTimeout(450);
        await page.screenshot({ path: output + '/' + name + '.jpg', quality: 94 });
      }
      const bad = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            '.paper,.card,.inspection,.compass-marker,button,.inventory,.watch-banner,kbd',
          ),
        ]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.width &&
              r.height &&
              (r.left < -0.5 ||
                r.right > innerWidth + 0.5 ||
                r.top < -0.5 ||
                r.bottom > innerHeight + 0.5 ||
                el.scrollHeight - el.clientHeight > 2 ||
                el.scrollWidth - el.clientWidth > 2)
            );
          })
          .map((el) => el.className + ' ' + el.innerText),
      );
      assert.deepEqual(bad, [], name);
    };
    if (width === 2560) {
      // Isolated legacy profile, including all three earned heroes.
      await page.addInitScript(() => {
        localStorage.setItem(
          'wugeng_zhenhun_save_v1',
          JSON.stringify({
            unlockedCharacters: ['lin_jiu', 'chen_asi', 'zhuge_qing', 'liu_popo'],
            coins: 4321,
            totalKills: 8152,
            bestSurvivalSec: 1200,
            victories: 1,
            unlockedEvolutions: ['echo_bell'],
          }),
        );
      });
    }
    await page.goto(server.resolvedUrls.local[0] + '?qa');
    await page.waitForSelector('#btn-play');
    if (width === 1920) {
      await page.click('#btn-settings');
      await page.click('[data-toggle="reduceShake"]');
      await page.click('[data-toggle="reduceFlash"]');
      await key('Escape');
      await page.click('#btn-play');
    } else {
      await key('Enter');
    }
    assert.equal(await page.locator('[data-char]').count(), 6);
    assert.equal(await page.locator('.portrait.locked').count(), width === 2560 ? 0 : 3);
    if (width === 2560) assert.equal((await page.innerText('.money')).trim(), '4321');
    const ids = ['lin_jiu', 'chen_asi', 'zhuge_qing', 'liu_popo', 'sword_immortal', 'talisman_master'];
    for (const [index, id] of ids.entries()) {
      await key(String(index + 1));
      assert.equal(await page.getAttribute('.portrait.picked', 'data-char'), id);
      assert.equal(await page.isDisabled('#btn-start-run'), width !== 2560 && index > 0 && index < 4);
    }
    await key('ArrowRight');
    assert.equal(await page.getAttribute('.portrait.picked', 'data-char'), 'lin_jiu');
    await key('Enter');
    await page.waitForSelector('.hud-root:visible');
    await page.evaluate(async () => {
      const g = window.__game;
      g.app.ticker.stop();
      g.tick(0.016);
      g.player.hp = 24;
      g.player.xp = g.player.xpToNext - 1;
      g.player.shrineBuffTimer = 16;
      g.tick(0.016);
      g.app.render();
    });
    await page.waitForSelector('.hud-root.low-life');
    await check('health');
    await page.evaluate(() => {
      const g = window.__game;
      g.player.xp = g.player.xpToNext * 7;
      // Stable first draw for screenshots. Restore normal randomness for subsequent rolls.
      const random = Math.random;
      try {
        Math.random = () => 0.07;
        g.tick(0.016);
      } finally {
        Math.random = random;
      }
    });
    await page.waitForSelector('[data-choice]');
    await check('refine');
    assert.equal(await page.locator('[data-choice]').count(), 3);
    assert.match(await page.innerText('#choice-preview'), /组合加成/);
    assert.doesNotMatch(await page.innerText('.level-up'), /冷却|投射物/);
    assert.equal(
      await page.evaluate(() => {
        const g = window.__game;
        g.tick(1);
        return g.player.levelDelay;
      }),
      12,
    );
    const left = page.locator('[data-choice]').first();
    await page.evaluate(() =>
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', repeat: true })),
    );
    assert.equal(await page.evaluate(() => document.activeElement.dataset.key), 'Digit1');
    await key('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.key), 'KeyR');
    assert.match(await page.innerText('#choice-preview'), /重抽机会/);
    await key('ArrowUp');
    await key('ArrowLeft');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.key), 'Digit3');
    await key('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.key), 'Digit1');
    await page.mouse.move(1, 1);
    await page.locator('[data-choice]').nth(1).hover();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.key), 'Digit2');
    assert.match(await page.innerText('#choice-preview'), /24 → 30/);
    await check('refine-upgrade');
    await key('r');
    assert.equal(await page.locator('[data-reroll]').isDisabled(), true);
    await left.dblclick();
    await key('Numpad1');
    await key('2');
    assert.deepEqual(
      await page.evaluate(() => {
        const g = window.__game;
        const p = g.player;
        const items = [...p.weapons.values(), ...p.passives.values()];
        return [g.state, p.level, g.pendingLevelUps, items.reduce((sum, level) => sum + level, 0)];
      }),
      ['PLAYING', 2, 0, 2],
    );
    assert.match(await page.innerText('#hud-xp-text'), /12 秒后升级/);
    await page.evaluate(() => {
      const g = window.__game;
      // Isolate the timer from incidental damage during this stationary low-health test.
      g.player.invulnTimer = 13;
      for (let i = 0; i < 239; i++) g.tick(0.05);
    });
    assert.equal(await page.evaluate(() => window.__game.state), 'PLAYING');
    assert.match(await page.innerText('#hud-xp-text'), /1 秒后升级/);
    await page.evaluate(() => window.__game.tick(0.05));
    assert.equal(await page.evaluate(() => window.__game.state), 'LEVEL_UP');
    await key('Numpad1');
    assert.equal(await page.evaluate(() => window.__game.state), 'PLAYING');
    await page.evaluate(async () => {
      const { generateLevelUpChoices } = await import('/src/combat/WeaponSystem.ts');
      // The fifth element completes two pairs and the full set at the same time.
      const gear = new Map([
        ['peach_sword', 7],
        ['fire_talisman', 1],
        ['bagua_mirror', 1],
        ['coin_sword', 1],
      ]);
      const pool = generateLevelUpChoices(gear, new Map([['jade', 2]]), 99);
      window.__game.ui.modals.showLevelUp({
        level: 13,
        choices: ['gourd', 'jade', 'peach_sword'].map((id) => pool.find((c) => c.id === id)),
        rerollsLeft: 0,
        onPick: () => {},
        onReroll: () => {},
      });
    });
    assert.match(await page.innerText('#choice-preview'), /五行齐全/);
    await check('refine-combos');
    await key('ArrowRight');
    assert.match(await page.innerText('#choice-preview'), /36 点 → 54 点/);
    await check('refine-passive');
    await page.evaluate(async () => {
      const { generateLevelUpChoices } = await import('/src/combat/WeaponSystem.ts');
      const choices = generateLevelUpChoices(new Map(), new Map(), 99).filter(
        (c) => c.id === 'seal' || c.id === 'sandals',
      );
      window.__game.ui.modals.showLevelUp({
        level: 72,
        choices,
        rerollsLeft: 1,
        onPick: () => {},
        onReroll: () => {
          throw new Error('Cannot reroll a complete set');
        },
      });
    });
    await key('r');
    assert.match(await page.innerText('#choice-preview'), /用法/);
    assert.equal(await page.locator('[data-reroll]').isDisabled(), true);
    await check('refine-short');
    await page.evaluate(() => window.__game.ui.modals.hide());
    await page.evaluate(async () => {
      const { EVOLUTIONS } = await import('/src/config/weapons.ts');
      const g = window.__game,
        p = g.player;
      // The preceding picks are random. Start with a fresh loadout before testing the full grid.
      p.reset('lin_jiu', g.save);
      for (const e of EVOLUTIONS.slice(0, 6)) {
        for (let i = 0; i < 8; i++) p.addOrUpgradeWeapon(e.from, g.save);
        p.addOrUpgradePassive(e.passive, g.save);
      }
      g.tick(0.016);
      g.pendingChests = 1;
      g.nextReward();
    });
    await check('recipes');
    await key('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.key), 'Digit3');
    await key('1');
    await check('branch');
    await key('Escape');
    await key('2');
    await key('Numpad2');
    await check('treasure');
    await key('Enter');
    await key('Escape');
    await check('inspect');
    await key('ArrowUp');
    await key('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.focus), '1');
    assert.equal(await page.evaluate(() => window.__game.player.focus), null);
    await page.locator('[data-inspect]').nth(2).hover();
    assert.equal(await page.locator('[data-inspect]').nth(2).getAttribute('aria-pressed'), 'true');
    await key('Escape');
    assert.equal(await page.evaluate(() => window.__game.state), 'PLAYING');
    assert.deepEqual(errors, []);
    console.log(width + '×' + height, 'OK');
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
