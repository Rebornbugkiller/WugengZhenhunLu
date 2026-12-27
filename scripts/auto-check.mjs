// Synthetic inventory checks; Playwright uses a new profile for each viewport.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const out = process.argv[2] ?? '.work/auto-check';
await mkdir(out, { recursive: true });
const server = await createServer({
  logLevel: 'error',
  cacheDir: 'node_modules/.vite-auto-check',
  server: { host: '127.0.0.1', port: 5352, watch: null, hmr: false, open: false },
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
  for (const [width, height] of [
    [1280, 720],
    [1440, 900],
    [1920, 1080],
    [2560, 1440],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const press = (key) => page.keyboard.press(key);
    const status = () => page.getAttribute('[data-auto]', 'aria-pressed');
    const check = async (name) => {
      await page.waitForTimeout(400);
      const bad = await page.evaluate(() =>
        [...document.querySelectorAll('.paper,button,.inspection,.card,#hud-enhancement')]
          .filter((node) => {
            const r = node.getBoundingClientRect();
            return (
              r.width &&
              r.height &&
              (r.left < -1 ||
                r.top < -1 ||
                r.right > innerWidth + 1 ||
                r.bottom > innerHeight + 1 ||
                node.scrollWidth - node.clientWidth > 2 ||
                node.scrollHeight - node.clientHeight > 2)
            );
          })
          .map((n) => n.className + ' ' + n.innerText),
      );
      if (width === 1280) await page.screenshot({ path: join(out, name + '.jpg'), quality: 94 });
      assert.deepEqual(bad, [], name);
    };
    const enter = async () => {
      await page.waitForSelector('#btn-play');
      await press('Enter');
      await press('5');
      await press('Enter');
      await page.waitForSelector('#hud-barrage[data-hero="sword_immortal"]:visible');
      await page.evaluate(() => {
        const g = window.__game;
        g.app.ticker.stop();
        g.tick(0.02);
        g.app.render();
      });
    };
    const force = async (type) => {
      await page.evaluate(async (type) => {
        const { BASE_WEAPON_IDS: B, WEAPONS: W } = await import('/src/config/weapons.ts');
        const { PASSIVE_LIST: P } = await import('/src/config/passives.ts');
        const g = window.__game,
          p = g.player;
        if (type === 'full') {
          const gear = ['coin_sword', ...B.filter((id) => id !== 'coin_sword')].slice(0, 6);
          for (const [i, id] of gear.entries())
            for (let j = p.weapons.get(id) || 0; j < W[id].levels.length - (i < 3 ? 1 : 0); j++)
              p.addOrUpgradeWeapon(id, g.save);
          for (const def of P.slice(0, 6))
            for (let j = p.passives.get(def.id) || 0; j < def.maxLevel; j++)
              p.addOrUpgradePassive(def.id, g.save);
        }
        p.levelDelay = 0;
        p.xp = p.xpToNext;
        g.tick(0.02);
        g.tick(0.02);
        g.app.render();
      }, type);
    };
    await page.goto(server.resolvedUrls.local[0] + '?qa');
    await enter();
    await force('normal');
    assert.equal(await status(), 'false');
    await press('f');
    assert.equal(await status(), 'true');
    assert.equal(await page.locator('[data-choice]').count(), 3);
    // A first pointer sample has zero displacement and must not override a keyboard selection.
    await page.mouse.move(4, 4);
    await page.locator('[data-auto]').hover();
    await check('auto-card');
    assert.match(await page.textContent('#choice-preview'), /全是已有装备/);
    await press('1');
    await press('Escape');
    assert.equal(await status(), 'true');
    await page.locator('[data-auto]').click();
    assert.equal(await status(), 'false');
    await press('f');
    assert.equal(await status(), 'true');
    await check('auto-pause');
    await press('Escape');
    await page.reload();
    await enter();
    await press('Escape');
    assert.equal(await status(), 'true');
    await press('Escape');
    await force('full');
    assert.equal(await page.evaluate(() => window.__game.state), 'PLAYING');
    assert.match(await page.innerText('#hud-enhancement'), /子母铜钱剑.*8 级/s);
    await check('auto-hud');
    await page.evaluate(() => {
      let g = window.__game;
      for (let i = 0; i < 63; i++) g.tick(0.05);
      g.app.render();
    });
    assert.equal(await page.isVisible('#hud-enhancement'), false);
    await press('Escape');
    await press('f');
    await press('Escape');
    await force('normal');
    assert.equal(await page.locator('[data-choice]').count(), 2);
    assert.equal(await page.locator('[data-reroll]').isEnabled(), false);
    await press('1');
    await press('Escape');
    await page.locator('[data-end]').click();
    await page.locator('[data-confirm]').click();
    assert.match(await page.innerText('.score'), /自动强化\s*1 次/);
    await check('auto-settlement');
    assert.deepEqual(errors, []);
    console.log(
      width + '×' + height,
      'PASS toggle, manual choice, saved preference, starter upgrade, HUD expiry, disable and settlement',
    );
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
