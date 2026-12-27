import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkPackage, compareResult, endpoint } from './windows-smoke.mjs';

async function directory(t) {
  const dir = await mkdtemp(join(tmpdir(), '五更 验证-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('Windows DevTools file handles Unicode paths, CRLF and incomplete writes, never a foreign host', async t => {
  const profile = await directory(t);
  const file = join(profile, 'DevToolsActivePort');
  const path = '/devtools/browser/d7a4499a-59b6-47ec-8da6-1064425be8ae';
  assert.equal(await endpoint(profile), undefined);
  for (const content of ['40101', '40101\n/devtools/browser/d7a', '0\n' + path,
    '65536\n' + path, '40101\nws://other.invalid' + path]) {
    await writeFile(file, content);
    assert.equal(await endpoint(profile), undefined);
  }
  await writeFile(file, '40101\r\n' + path + '\r\n');
  assert.equal(await endpoint(profile), 'ws://127.0.0.1:40101' + path);
});

test('rejects installers and a renamed x86 executable before launching', async t => {
  await assert.rejects(checkPackage('五更镇魂录-Windows-x64-1.1.2.exe', '1.1.2'), /installer/);
  const file = join(await directory(t), '五更镇魂录.exe');
  const stub = Buffer.alloc(70);
  stub.write('MZ');
  stub.writeUInt32LE(64, 60);
  stub.write('PE', 64);
  stub.writeUInt16LE(0x14c, 68);
  await writeFile(file, stub);
  await assert.rejects(checkPackage(file, '1.1.2'), /x64/);
});

const empty = { main: null, backup: null };
const base = { settings: { muted: true }, totalKills: 0, coins: 0, bestSurvivalSec: 0,
  victories: 0, sealedVictories: 0, unlockedCharacters: ['lin_jiu', 'sword_immortal', 'talisman_master'],
  discoveredWeapons: ['peach_sword'], bestiaryKills: {} };
const sword = { ...base, bestSurvivalSec: 3.64, totalKills: 2, coins: 1, bestiaryKills: { a: 2 },
  discoveredWeapons: [...base.discoveredWeapons, 'coin_sword'] };
const one = { main: JSON.stringify(sword), backup: JSON.stringify(base) };
const talisman = { ...sword, totalKills: 5, bestiaryKills: { a: 2, b: 3 },
  discoveredWeapons: [...sword.discoveredWeapons, 'fire_talisman'] };
const two = { main: JSON.stringify(talisman), backup: one.main };
const score = { seconds: 2, kills: 3, coins: 0 };
test('two real result layouts match cumulative progression and the earlier best time', () => {
  const first = compareResult(one, empty, { seconds: 3, kills: 2, coins: 1 }, 'sword_immortal');
  const second = compareResult(two, one, score, 'talisman_master');
  assert.equal(first.saveHash, second.backupHash);
  assert.notEqual(first.saveHash, second.saveHash);
});

test('a changed backup, missing weapon, incorrect tally or reset settings fails validation', () => {
  assert.throws(() => compareResult({ ...two, backup: one.backup }, one, score, 'talisman_master'));
  for (const change of [{ discoveredWeapons: sword.discoveredWeapons }, { coins: 8 }, { totalKills: 3 },
    { bestSurvivalSec: 2 }, { settings: { muted: false } }, { bestiaryKills: { a: 4 } }]) {
    const modified = { ...two, main: JSON.stringify({ ...talisman, ...change }) };
    assert.throws(() => compareResult(modified, one, score, 'talisman_master'));
  }
});
