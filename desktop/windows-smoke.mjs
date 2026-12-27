// Windows QA for the packaged game, invoked through the shared desktop/smoke.mjs flow.
//   node desktop/smoke.mjs --windows
//   node desktop/smoke.mjs --windows --app "C:\Games\五更镇魂录\五更镇魂录.exe"
//   node desktop/smoke.mjs --windows --verify-only [--version 1.1.2]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { open, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { extractFile, statFile } from '@electron/asar';

const saveKey = 'wugeng_zhenhun_save_v1';
const art = ['gate', 'heroes3', 'portraits2', 'tiles', 'ghosts1', 'ghosts2', 'kings', 'relics'];
const sound = ['night', 'battle', 'village', 'town', 'tomb', 'watch', 'storm', 'slash', 'rooster'];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

export async function checkPackage(executable, version) {
  // The NSIS bootstrapper is 32-bit. Never launch a setup program as a smoke test.
  assert.equal(basename(executable), '五更镇魂录.exe', 'Pass the game executable, not the NSIS installer');
  const file = await open(executable, 'r');
  try {
    const header = Buffer.alloc(64);
    assert.equal((await file.read(header, 0, 64, 0)).bytesRead, 64);
    assert.equal(header.readUInt16LE(0), 0x5a4d, 'DOS header');
    const pe = header.readUInt32LE(60);
    assert.equal((await file.read(header, 0, 6, pe)).bytesRead, 6);
    assert.equal(header.readUInt32LE(0), 0x4550, 'PE signature');
    assert.equal(header.readUInt16LE(4), 0x8664, 'Expected a Windows x64 game');
  } finally {
    await file.close();
  }
  const archive = join(dirname(executable), 'resources', 'app.asar');
  const assets = {};
  function read(name) {
    const path = join(...name.split('/'));
    const bytes = extractFile(archive, path);
    assert.ok(bytes.length > 0, name);
    assert.equal(hash(bytes), statFile(archive, path).integrity.hash, name);
    return bytes;
  }
  const pkg = JSON.parse(read('package.json').toString());
  assert.equal(pkg.name, 'wugeng-zhenhun-lu');
  assert.equal(pkg.version, version, 'Wrong packaged game version');
  assert.equal(pkg.main, 'main.cjs');
  const background = read('main.cjs').includes('background-check');
  read('protocol.cjs');
  for (const name of ['index.html', 'fonts/ma-shan-zheng.css', 'fonts/noto-serif-sc.css',
    ...art.map(key => 'paint/' + key + '.png'), ...sound.map(key => 'sound/' + key + '.mp3')]) {
    assets[name] = hash(read('dist/' + name));
  }
  return { version: pkg.version, background, assets };
}

// A Windows GUI executable may not write the DevTools address to stderr.
// Never use a stale endpoint after restarting with the same profile.
export async function endpoint(profile) {
  try {
    const text = await readFile(join(profile, 'DevToolsActivePort'), 'utf8');
    const match = /^(\d{1,5})\r?\n(\/devtools\/browser\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})$/i.exec(text.trim());
    if (match && +match[1] > 0 && +match[1] < 65536) return 'ws://127.0.0.1:' + match[1] + match[2];
  } catch (e) {
    if (!['ENOENT', 'EBUSY', 'EPERM'].includes(e.code)) throw e;
  }
}

async function readSave(page) {
  return page.evaluate(key => {
    const status = document.querySelector('#save-status');
    if (!status?.hidden) throw Error('Save warning: ' + status?.textContent);
    return { main: localStorage.getItem(key), backup: localStorage.getItem(key + '_backup') };
  }, saveKey);
}

export function compareResult(raw, previous, score, hero) {
  const before = previous.main ? JSON.parse(previous.main) : { totalKills: 0, coins: 0, bestSurvivalSec: 0 };
  const data = JSON.parse(raw.main);
  const backup = JSON.parse(raw.backup);
  assert.equal(data?.settings.muted, true, 'Mute setting lost');
  if (previous.main) assert.equal(raw.backup, previous.main, 'Backup must be the previous save');
  else {
    assert.equal(backup?.bestSurvivalSec, 0, 'First backup must be the settings save');
    assert.equal(backup?.settings?.muted, true, 'First backup missing settings');
  }
  assert.ok(data.unlockedCharacters.includes(hero));
  assert.ok(data.discoveredWeapons.includes(hero === 'sword_immortal' ? 'coin_sword' : 'fire_talisman'));
  assert.equal(data.totalKills, before.totalKills + score.kills, 'Kill tally');
  assert.equal(data.coins, before.coins + score.coins, 'Coin tally');
  assert.equal(Math.floor(data.bestSurvivalSec), Math.max(Math.floor(before.bestSurvivalSec), score.seconds));
  assert.equal(Object.values(data.bestiaryKills).reduce((total, count) => total + count, 0), data.totalKills);
  assert.equal(data.victories, 0);
  assert.equal(data.sealedVictories, 0);
  return { hero, ...score, saveHash: hash(raw.main), backupHash: hash(raw.backup) };
}

export async function prepareWindows(output) {
  const { values } = parseArgs({ options: {
    windows: { type: 'boolean' }, qa: { type: 'boolean' }, app: { type: 'string' }, version: { type: 'string' },
    'verify-only': { type: 'boolean' },
  } });
  const verifyOnly = values['verify-only'];
  if (!verifyOnly && process.platform !== 'win32') throw Error('Windows required. Use --windows --verify-only for static checks.');
  const executable = resolve(values.app ?? join(output, 'win-unpacked', '五更镇魂录.exe'));
  const version = values.version ?? JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version;
  const pkg = await checkPackage(executable, version);
  console.log('Windows x64 package', pkg.version, Object.keys(pkg.assets).length, 'critical assets verified, background mode:', pkg.background);
  if (verifyOnly) {
    console.log('Static inspection only. Windows launch and persistence were not tested.');
    return { verifyOnly };
  }
  if (!pkg.background) console.warn('Older package: audio is muted, but a game window may appear.');
  const reports = join(output, '.smoke', 'windows');
  const result = { version, platform: process.platform, nodeArch: process.arch, started: new Date().toISOString(),
    backgroundSupported: pkg.background, criticalAssets: pkg.assets,
    successfulExits: 0, restartsChecked: 0, runs: [] };
  let expected = { main: null, backup: null };
  return {
    executable, reports, endpoint,
    beforeSpawn: profile => rm(join(profile, 'DevToolsActivePort'), { force: true }),
    async onBoot(page, profile, restart) {
      // The app itself creates this nested directory. Check before changing settings.
      assert.ok((await stat(profile)).isDirectory(), 'Isolated user-data-dir was not created');
      assert.deepEqual(await readSave(page), expected, 'Game save or backup changed on startup');
      if (restart) {
        result.restartsChecked++;
        return;
      }
      // Fetch art and fonts through the actual packaged protocol. Audio is checked
      // separately by the shared flow, using the game's requests and the decoder.
      const names = Object.keys(pkg.assets).filter(name => !name.startsWith('sound/'));
      const loaded = await page.evaluate(async names => {
        const assets = {};
        for (const name of names) {
          const response = await fetch('./' + name);
          if (!response.ok) throw Error(name + ' HTTP ' + response.status);
          const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
          assets[name] = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
        }
        return assets;
      }, names);
      for (const name of names) assert.equal(loaded[name], pkg.assets[name], name);
      result.protocolAssets = names;
    },
    async onField(page, hero) {
      await page.waitForFunction(() => {
        const time = document.querySelector('#hud-watch-timer')?.textContent;
        const pct = document.querySelector('#hud-barrage-percent')?.textContent;
        return time && !time.startsWith('00:00') && parseInt(pct, 10) > 0;
      });
      if (hero === 'talisman_master') await page.screenshot({ path: join(reports, 'field-talisman.png') });
    },
    async finishRun(page, restart) {
      const hero = restart ? 'talisman_master' : 'sword_immortal';
      if (!(await page.isVisible('[data-resume]'))) await page.keyboard.press('Escape');
      await page.click('[data-end]');
      await page.focus('[data-confirm]');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.score');
      assert.equal(await page.textContent('#dialog-heading'), '收坛归观');
      const [time, kills, coins] = await page.locator('.score h3').allTextContents();
      assert.match(time, /^\d\d:\d\d$/);
      const seconds = Number(time.slice(0, 2)) * 60 + Number(time.slice(-2));
      assert.ok(seconds >= 1, 'Clock did not advance');
      const current = await readSave(page);
      result.runs.push(compareResult(current, expected, { seconds, kills: Number(kills), coins: Number(coins) }, hero));
      expected = current;
      await page.screenshot({ path: join(reports, 'score-' + hero + '.png') });
      await page.click('.dialog [data-back]');
      await page.waitForSelector('#btn-play');
    },
    async quit(page, exited) {
      await page.waitForSelector('#exit-game');
      await page.evaluate(() => setTimeout(() => document.querySelector('#exit-game').click(), 0));
      const exit = await Promise.race([exited, delay(15000, null, { ref: false })]);
      assert.deepEqual(exit, [0, null], 'Game did not exit cleanly via its menu');
      result.successfulExits++;
    },
    async report(error) {
      result.status = error ? 'failed' : 'passed';
      result.error = error?.message;
      result.finished = new Date().toISOString();
      await writeFile(join(reports, 'summary.json'), JSON.stringify(result, null, 2) + '\n');
      console.log('Windows application report', join(reports, 'summary.json'));
    },
  };
}
