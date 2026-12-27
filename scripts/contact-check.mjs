// Check impact, recovery, hurt direction and comfort settings in the actual Pixi renderer.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
const out = process.argv[2] ?? 'verification/contact';
await mkdir(out, { recursive: true });
const server = await createServer({
  cacheDir: 'node_modules/.vite-contact',
  server: { host: '127.0.0.1', port: 5294, watch: null, open: false, hmr: false },
  logLevel: 'error',
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0] + '?qa');
  await page.waitForSelector('#btn-play');
  await page.evaluate(() => window.__game.app.ticker.stop());
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hud-root:visible');
  await page.evaluate(() => {
    const g = window.__game;
    window.setupFight = (reduce = false) => {
      const s = g.save.state.settings;
      s.reduceFlash = s.reduceShake = reduce;
      g.startRun('lin_jiu');
      const p = g.player;
      p.stats.critChance = 1;
      g.enemies.spawnEnemy('walking_corpse', 99, -43, 3);
      g.enemies.spawnEnemy('wandering_soul', 116, 4);
      g.enemies.spawnEnemy('paper_boy', 88, 64);
      for (let j = 0; j < 15; j++) {
        const a = (2 * Math.PI * j) / 15 + 0.7;
        g.enemies.spawnEnemy(
          j % 3 === 0 ? 'walking_corpse' : 'wandering_soul',
          Math.cos(a) * 270,
          Math.sin(a) * 192,
        );
      }
    };
    window.setupFight();
  });
  async function step(n, name) {
    const stats = await page.evaluate((n) => {
      const g = window.__game;
      for (let i = 0; i < n; i++) g.tick(1 / 60);
      g.app.render();
      return {
        time: g.director.elapsedSec,
        kills: g.enemies.totalRunKills,
        hp: g.player.hp,
        fx: g.weapons.impactContainer.children.filter((i) => i.visible).length,
        dx: g.worldContainer.x + g.player.x - 640,
        dy: g.worldContainer.y + g.player.y - 360,
        text: g.atmosphere.activeTexts.map((i) => i.textObj.text),
        dir: g.atmosphere.hurtIndicator.rotation,
        mode: g.state,
      };
    }, n);
    if (name) {
      console.log(name, stats);
      await page.screenshot({ path: out + '/' + name + '.jpg', quality: 96 });
    }
    return stats;
  }
  await step(4, 'ready');
  const hit = await step(2, 'contact');
  assert.equal(hit.kills, 2);
  assert.ok(hit.fx > 0 && Math.hypot(hit.dx, hit.dy) > 0);
  assert.equal(hit.text.length, 3);
  await page.keyboard.down('w');
  await step(4, 'follow');
  await page.keyboard.up('w');
  assert.ok(await page.evaluate(() => window.__game.player.y < -8));
  const spent = await step(26, 'settle');
  assert.equal(spent.fx, 0);
  assert.equal(spent.dx, 0);
  assert.ok(Math.abs(spent.dy) < 0.001);
  await page.evaluate(() => {
    const g = window.__game;
    g.enemies.spawnEnemy('iron_corpse', -17, g.player.y + 2);
  });
  const hurt = await step(1, 'hurt');
  assert.ok(hurt.hp < spent.hp && Math.cos(hurt.dir) < -0.9 && hurt.text.some((t) => t.startsWith('−')));
  const immune = await step(3);
  assert.equal(immune.hp, hurt.hp);
  await page.evaluate(() => window.setupFight(true));
  const calm = await step(6, 'reduced');
  assert.ok(calm.fx < hit.fx && calm.kills === hit.kills && calm.dx === 0 && calm.dy === 0);
  assert.deepEqual(calm.text, hit.text);
  await page.evaluate(() => {
    const g = window.__game;
    window.setupFight();
    g.enemies.spawnEnemy('boss_ghost_bride', -174, -37);
    for (const id of ['fire_talisman', 'coin_sword', 'soul_bell']) g.player.addOrUpgradeWeapon(id, g.save);
    g.enemies.threats.lanes('ribbon', 32, 60, 0, 19);
  });
  await step(9, 'telegraph');
  await page.evaluate(() => {
    const g = window.__game;
    const a = g.atmosphere;
    a.spawnDamageText(10, 10, 13, 'normal', 12345);
    a.spawnDamageText(10, 10, 19, 'crit', 12345);
    if (a.byTarget.get(12345).textObj.text !== '32') throw Error('hit merge failed');
    a.reset();
    if (a.byTarget.size || a.activeTexts.length) throw Error('stale text on restart');
    g.weapons.reset();
    if (g.weapons.impactContainer.children.some((c) => c.visible)) throw Error('stale fx on restart');
  });
  await page.evaluate(() => {
    const g = window.__game;
    g.player.hp = 1;
    g.enemies.spawnEnemy('walking_corpse', -13, 0);
    g.tick(1 / 60);
    g.app.render();
  });
  await page.waitForSelector('.last-blow');
  await page.waitForTimeout(550);
  assert.match(await page.locator('.last-blow').innerText(), /荒冢行尸.*6/);
  await page.screenshot({ path: out + '/fallen.jpg', quality: 96 });
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => window.__game.state), 'PLAYING');
  assert.deepEqual(errors, []);
  console.log('Impact, movement, recovery, directional hurt, comfort, merge and reset passed.');
} finally {
  await browser.close();
  await server.close();
}
