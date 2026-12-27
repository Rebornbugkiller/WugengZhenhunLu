/** Exercise the built web client offline in fresh browser profiles. No test hooks. */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { preview } from 'vite';
import { chromium } from 'playwright-core';

const out = process.argv[2] ?? 'verification';
await mkdir(out, { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port: 5296, open: false }, logLevel: 'error' });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const url = server.resolvedUrls.local[0];
  for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
    [2560, 1440],
    [1440, 900],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url() + ' ' + r.status());
    });
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
    });
    await page.route('**/*', (route) =>
      route.request().url().startsWith(url) ? route.continue() : route.abort(),
    );
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#btn-play');
    assert.equal(await page.evaluate(() => typeof window.__game), 'undefined');
    const verify = async (name) => {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((i) => i.decode()));
      });
      const overflow = await page.evaluate(() =>
        [...document.querySelectorAll('button,h1,h2,input')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.width &&
              r.height &&
              (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
            );
          })
          .map((e) => e.textContent),
      );
      assert.deepEqual(overflow, [], name);
      if (width === 1920) {
        await page.waitForTimeout(name === 'title' ? 850 : 350);
        await page.screenshot({ path: out + '/' + name + '.jpg', quality: 95 });
      }
    };
    await verify('title');
    const key = (k) => page.keyboard.press(k);
    await key('ArrowDown');
    await key('Enter');
    await page.waitForSelector('.temple');
    await verify('temple');
    await key('Escape');
    await key('ArrowDown');
    await key('Enter');
    await verify('compendium');
    await key('ArrowDown');
    await page.waitForFunction(() => document.querySelector('.journal')?.scrollTop > 0);
    await page.click('[data-book="4"]');
    assert.match(await page.innerText('.manual'), /万剑归宗.*万符天火/);
    await verify('manual');
    await key('Escape');
    await key('ArrowDown');
    await key('Enter');
    await verify('settings');
    await page.click('[data-toggle="reduceShake"]');
    await key('Escape');
    await page.click('#btn-play');
    await verify('select');
    assert.equal(await page.locator('[data-char]').count(), 6);
    assert.equal(await page.locator('.portrait.locked').count(), 3);
    assert.equal(await page.getAttribute('.portrait.picked', 'data-char'), 'lin_jiu');
    await key('ArrowLeft');
    assert.equal(await page.getAttribute('.portrait.picked', 'data-char'), 'talisman_master');
    await key('ArrowRight');
    assert.equal(await page.getAttribute('.portrait.picked', 'data-char'), 'lin_jiu');
    for (const [id, skill, weapon] of [
      ['sword_immortal', '万剑归宗', '子母铜钱剑'],
      ['talisman_master', '万符天火', '镇尸阳火符'],
    ]) {
      if (id === 'sword_immortal') await key('Numpad5');
      else await page.click('[data-char="talisman_master"]');
      assert.equal(await page.getAttribute('.portrait.picked', 'data-char'), id);
      assert.ok(await page.isEnabled('#btn-start-run'));
      assert.equal(await page.textContent('.starter h3'), weapon);
      await verify('select-' + id);
      await key('Enter');
      await page.waitForSelector('#hud-barrage[data-hero="' + id + '"]:visible');
      assert.equal(await page.textContent('#hud-barrage-name'), skill);
      assert.equal(await page.textContent('#hud-barrage-rank'), '一阶');
      assert.equal(await page.getAttribute('#hud-weapons .equip-slot', 'title'), weapon);
      await verify('field-' + id);
      assert.ok(
        await page
          .locator('#hud-weapons img')
          .first()
          .evaluate((icon) => {
            const box = icon.getBoundingClientRect(),
              cell = icon.parentElement.getBoundingClientRect();
            return (
              box.top >= cell.top &&
              box.bottom <= cell.bottom &&
              box.left >= cell.left &&
              box.right <= cell.right
            );
          }),
        'Starting weapon must fit its own HUD slot',
      );
      await key('Escape');
      assert.ok((await page.innerText('.pause-barrage')).includes(skill));
      await verify('pause-' + id);
      await page.click('[data-damage]');
      assert.ok((await page.innerText('.dialog .eyebrow')).includes(skill + '、五气朝元和雄黄酒计入' + weapon));
      await verify('ledger-' + id);
      await key('Escape');
      await page.click('[data-end]');
      await page.click('[data-confirm]');
      await page.click('.dialog [data-back]');
      await page.click('#btn-play');
    }
    await key('1');
    // Inspecting a locked portrait must not trap keyboard users in Back → Play.
    await page.click('[data-char="liu_popo"]');
    assert.ok(await page.isDisabled('#btn-start-run'));
    await key('Escape');
    await key('Enter');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'btn-start-run');
    await key('Enter');
    await page.waitForSelector('.hud-root:visible');
    assert.ok(await page.isHidden('#hud-barrage'));
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.down();
    await page.mouse.move(width / 2 + 120, height / 2);
    await page.waitForTimeout(530);
    await page.mouse.up();
    await page.keyboard.down('a');
    await page.waitForTimeout(590);
    await page.keyboard.up('a');
    await page.waitForTimeout(2650);
    await verify('field');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.waitForSelector('[data-resume]');
    await verify('pause');
    await page.click('[data-damage]');
    await verify('ledger');
    await key('Escape');
    await page.click('[data-end]');
    await page.click('[data-confirm]');
    await verify('abandon');
    await page.click('[data-retry]');
    await page.waitForSelector('.hud-root:visible');
    await key('Escape');
    await key('Enter');
    await page.waitForSelector('.dialog:visible', { state: 'hidden' });
    await page.reload();
    await page.click('#btn-settings');
    assert.equal(await page.getAttribute('[data-toggle="reduceShake"]', 'aria-pressed'), 'true');
    assert.deepEqual(errors, []);
    console.log(width + 'x' + height, 'OK');
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
