import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const qa = process.argv.includes('--qa');
const output = resolve(qa ? 'release/.qa' : 'release');
const windows = (process.platform === 'win32' && !qa) ||
  process.argv.some(arg => ['--windows', '--verify-only', '--app'].includes(arg.split('=')[0]))
  ? await (await import('./windows-smoke.mjs')).prepareWindows(output)
  : null;
const reports = windows?.reports ?? join(output, '.smoke');
const product = '五更镇魂录';
const executable = windows?.executable ?? (process.platform === 'darwin'
  ? join(output, 'mac-arm64', product + '.app', 'Contents', 'MacOS', product)
  : join(output, 'win-unpacked', product + '.exe'));

async function check(profile, restart, verifyOnly = false) {
  if (windows) await windows.beforeSpawn(profile);
  const child = spawn(executable, [
    '--user-data-dir=' + profile, '--remote-debugging-port=0', '--start-minimized', '--mute-audio', '--background-check',
  ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let stderr = '';
  let browser;
  const errors = [];
  const exited = once(child, 'exit');
  // Startup can reject before the exit code is awaited (e.g. a missing DLL).
  exited.catch(() => {});
  try {
    const url = await new Promise((ok, fail) => {
      let poll;
      const finish = (error, url) => {
        clearTimeout(timeout);
        clearInterval(poll);
        if (error) fail(error);
        else ok(url);
      };
      const timeout = setTimeout(() => finish(new Error('Desktop startup timeout: ' + stderr)), windows ? 45000 : 20000);
      if (windows) poll = setInterval(() => {
        windows.endpoint(profile).then(url => { if (url) finish(null, url); }, finish);
      }, 250);
      child.stderr.on('data', data => {
        stderr = (stderr + data).slice(-6000);
        if (/\[desktop-check\] \d+ (window-shown|ready visible)/.test(stderr) && !errors.includes('Unexpected visible window')) {
          errors.push('Unexpected visible window');
        }
        const ws = stderr.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[a-z\d-]+)/i);
        if (ws) finish(null, ws[1]);
      });
      child.on('error', finish);
      child.on('exit', code => finish(new Error('Desktop exited ' + code + ': ' + stderr)));
    });
    browser = await chromium.connectOverCDP(url, { timeout: 30000 });
    const context = browser.contexts()[0];
    const page = context.pages()[0] || await context.waitForEvent('page');
    const soundRequests = new Map();
    page.on('pageerror', err => errors.push(String(err)));
    page.on('console', msg => {
      if (msg.type() === 'error' || /使用备用音效|音轨未能播放|outputs zeroes/i.test(msg.text())) errors.push(msg.text());
    });
    page.on('requestfailed', req => {
      // Chromium cancels some speculative range loads after reading media metadata.
      const detail = req.failure()?.errorText;
      if (detail !== 'net::ERR_ABORTED') errors.push(req.url() + ' ' + detail);
    });
    page.on('response', res => {
      if (res.status() >= 400) errors.push(res.url() + ' ' + res.status());
      if (res.url().startsWith('wugeng://game/sound/') && res.ok()) {
        soundRequests.set(res.url().split('/').pop(), res.status());
      }
    });
    page.setDefaultTimeout(30000);
    await page.waitForURL('wugeng://game/index.html');
    await page.waitForSelector('#canvas-container canvas');
    await page.waitForSelector('#ui-layer button:visible');
    async function checkImages() {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map(image => image.decode()));
      });
    }
    await checkImages();
    const snapshot = await page.evaluate(() => ({
      origin: location.origin,
      node: typeof window.require,
      secure: window.isSecureContext,
      expected: localStorage.getItem('desktop-probe'),
      artLoaded: [...document.images].every(el => el.complete && el.naturalWidth > 0),
      actions: [...document.querySelectorAll('button')].map(b => b.textContent.trim()).slice(0, 8),
    }));
    console.log(restart ? 'Restart' : 'Boot', snapshot);
    assert.equal(snapshot.origin, 'wugeng://game');
    assert.equal(snapshot.node, 'undefined');
    assert.equal(snapshot.secure, true);
    assert.equal(snapshot.artLoaded, true);
    assert.equal(snapshot.expected, restart ? 'ok' : null);
    if (windows) await windows.onBoot(page, profile, restart);
    const currentMenu = !qa || await page.locator('#btn-play').isVisible();
    // Observe the game's own streaming elements, starting before the first user gesture.
    const liveAudio = currentMenu && !restart && await page.evaluateHandle(() => {
      const sources = [];
      const create = AudioContext.prototype.createMediaElementSource;
      AudioContext.prototype.createMediaElementSource = function (element) {
        sources.push(element);
        return create.call(this, element);
      };
      return sources;
    });
    if (currentMenu) {
      await page.click('#btn-settings');
      const mute = page.locator('[data-toggle="muted"]');
      if (!restart) await mute.click();
      assert.equal(await mute.getAttribute('aria-pressed'), 'true', 'Mute setting did not persist');
      await page.click('[data-back]');
      if (restart && !verifyOnly) {
        await page.click('#btn-play');
        await page.click('[data-char="talisman_master"]');
        await page.click('#btn-start-run');
        await page.waitForSelector('#hud-barrage[data-hero="talisman_master"]:visible');
        assert.equal(await page.textContent('#hud-barrage-name'), '万符天火');
        if (windows) await windows.onField(page, 'talisman_master');
        await page.keyboard.press('Escape');
        await page.waitForSelector('[data-resume]');
      }
    }
    if (!restart) {
      await page.evaluate(() => localStorage.setItem('desktop-probe', 'ok'));
      if (currentMenu) await page.focus('#btn-play');
      await page.screenshot({ path: join(reports, 'menu.png'), animations: 'disabled' });
      if (currentMenu) {
        await page.click('#btn-temple');
        await checkImages();
        await page.click('[data-back]');
        await page.click('#btn-compendium');
        assert.equal(await page.locator('.recipe').count(), 8);
        for (let i = 0; i < 5; i++) {
          await page.click('[data-book="' + i + '"]');
          await checkImages();
        }
        await page.click('[data-back]');
        await page.click('#btn-play');
        assert.equal(await page.locator('[data-char]').count(), 6);
        assert.equal(await page.locator('.portrait.locked').count(), 3);
        await page.keyboard.press('5');
        assert.equal(await page.getAttribute('.portrait.picked', 'data-char'), 'sword_immortal');
        await checkImages();
        await page.screenshot({ path: join(reports, 'select.png'), animations: 'disabled' });
      }
      await page.click('#btn-start-run');
      await page.waitForSelector('.hud-root:visible');
      if (currentMenu) {
        await page.waitForSelector('#hud-barrage[data-hero="sword_immortal"]:visible');
        assert.equal(await page.textContent('#hud-barrage-name'), '万剑归宗');
      }
      await page.keyboard.down('d');
      await page.waitForTimeout(1200);
      await page.keyboard.up('d');
      if (windows) await windows.onField(page, 'sword_immortal');
      await page.screenshot({ path: join(reports, 'field.png') });
      if (liveAudio) {
        const playing = await liveAudio.evaluate(elements => elements.map(node => ({
          name: node.src.split('/').pop(), elapsed: node.currentTime, state: node.readyState,
          playing: !node.paused && !node.error,
        })));
        console.log('Audio streams', playing, 'game requests', Object.fromEntries(soundRequests));
        assert.equal(playing.length, 5);
        assert.ok(playing.every(node => node.playing && node.elapsed > 0 && node.state >= 2));
        assert.equal(soundRequests.size, 9);
      }
      await page.keyboard.press('Escape');
      const resume = qa ? '[data-resume],#btn-pause-resume' : '[data-resume]';
      await page.waitForSelector(resume);
      await page.screenshot({ path: join(reports, 'pause.png'), animations: 'disabled' });
      if (liveAudio) {
        const clips = await page.evaluate(async names => {
          const ctx = new OfflineAudioContext(2, 1, 44100);
          const results = [];
          for (const name of names) {
            const reply = await fetch('./sound/' + name);
            const clip = await ctx.decodeAudioData(await reply.arrayBuffer());
            const samples = clip.getChannelData(0);
            results.push({ name, status: reply.status, seconds: clip.duration.toFixed(2),
              audible: samples.some(sample => Math.abs(sample) > 0.001) });
          }
          return results;
        }, [...soundRequests.keys()]);
        console.log('Decoded', clips);
        assert.ok(clips.every(clip => clip.status === 200 && clip.audible));
      }
      await page.click(resume);
      await page.waitForSelector(resume, { state: 'hidden' });
    }
    if (windows && !verifyOnly) await windows.finishRun(page, restart);
    assert.deepEqual(errors, []);
    if (windows) {
      await windows.quit(page, exited);
      assert.deepEqual(errors, []);
    } else {
      await page.evaluate(() => window.close()).catch(() => {});
      await Promise.race([exited, delay(3500, undefined, { ref: false })]);
    }
  } catch (err) {
    console.error(stderr.slice(-1000), errors.slice(0, 5));
    throw err;
  } finally {
    await browser?.close().catch(() => {});
    if (child.pid && child.exitCode === null && !child.signalCode) {
      child.kill('SIGTERM');
      await Promise.race([exited, delay(3000, undefined, { ref: false })]);
    }
  }
}
if (!windows?.verifyOnly) {
  await mkdir(reports, { recursive: true });
  const temporary = await mkdtemp(join(tmpdir(), '五更测试 用户-'));
  const profile = windows ? join(temporary, '隔离 存档') : temporary;
  try {
    try {
      await check(profile, false);
      await check(profile, true);
      if (windows) await check(profile, true, true);
    } finally {
      await rm(temporary, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
    }
    if (windows) await windows.report();
    console.log('Local app boot and persistence passed.');
  } catch (error) {
    if (windows) await windows.report(error);
    throw error;
  }
}
