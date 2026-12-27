import { Texture } from 'pixi.js';
import { EnemyManager } from '../src/combat/EnemyManager.ts';
import { PlayerEntity } from '../src/combat/PlayerEntity.ts';
import { WeaponSystem, getAvailableEvolutions, generateLevelUpChoices } from '../src/combat/WeaponSystem.ts';
import { SaveManager } from '../src/core/SaveManager.ts';
import { PickupManager } from '../src/combat/PickupManager.ts';
import { WaveDirector } from '../src/combat/WaveDirector.ts';
import { SpatialHash } from '../src/core/SpatialHash.ts';

import { PASSIVES } from '../src/config/passives.ts';
import { CHARACTER_LIST } from '../src/config/characters.ts';
import type { PixelBaker } from '../src/art/PixelBaker';
import type { FolkAudioEngine } from '../src/audio/FolkAudioEngine';
import type { LandmarkManager } from '../src/world/LandmarkManager';
import type { AtmosphereRenderer } from '../src/art/AtmosphereRenderer';
import type { EnemyInstance } from '../src/combat/EnemyManager';
import type { LevelUpChoice } from '../src/combat/WeaponSystem';
import type { EnemyId } from '../src/config/enemies';
import type { WeaponId } from '../src/config/weapons';
import type { PassiveId } from '../src/config/passives';

/**
 * Run with npx vite-node scripts/balance.ts.
 * Fixed-step combat and progression probe only. It does not render, test human
 * skill or measure frame rates. The path circles an obstacle-free village,
 * detours for boss chests, and invokes magnetizeAllSouls every 90 seconds.
 * A defeat is recorded, then health is restored to sample all five watches.
 * The first defeat, if any, would end the actual run. No temple purchases.
 */
const noop = () => {};
const baker = {
  getTexture: () => Texture.EMPTY,
  getWhiteTexture: () => Texture.EMPTY,
} as unknown as PixelBaker;
const audio = new Proxy({} as FolkAudioEngine, { get: () => noop });
const landmarks = { damagePropsInRadius: noop } as unknown as LandmarkManager;
const atmosphere = { spawnDamageText: noop, triggerShake: noop } as unknown as AtmosphereRenderer;
const originalRandom = Math.random;
try {
  for (const { id: start } of CHARACTER_LIST) {
    let seed = 701;
    Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const save = new SaveManager(),
      p = new PlayerEntity(baker, start, save),
      grid = new SpatialHash<EnemyInstance>(),
      mgr = new EnemyManager(baker, grid),
      pickups = new PickupManager(baker),
      weapons = new WeaponSystem(),
      director = new WaveDirector();
    let deaths = 0,
      grab = 0,
      gained = 0,
      first = 0,
      choices = 0,
      buildAt = 0;
    console.log('角色', start, '  种子', seed);
    const kill = (e: EnemyInstance) => {
      pickups.spawnSoulGem(e.x, e.y, e.def.xpValue);
      if (e.def.isBoss) {
        pickups.spawn('chest', e.x, e.y);
        console.log('斩杀鬼王', e.def.id, Math.round(director.elapsedSec));
      }
    };
    const waves = { onWatchChanged: noop, onBannerEvent: noop, onDawnVictory: noop };
    const onEnemy = {
      onPlayerHit: (d: number) => {
        p.takeDamage(d);
        if (p.hp <= 0) {
          deaths++;
          if (!first) first = director.elapsedSec;
          p.hp = p.stats.maxHp;
        }
      },
      onEnemyKilled: kill,
      onBossSummon: (id: EnemyId, x: number, y: number) => mgr.spawnEnemy(id, x, y),
    };
    const spell = { onPropBroken: noop, onEnemyKilled: kill };
    const onPickup = {
      onXp: (v: number) => {
        gained += v;
        p.addXp(v);
      },
      onChest: () => {
        const evo = getAvailableEvolutions(p.weapons, p.passives)[0];
        if (evo) {
          const id = grab % 2 ? evo.to : evo.alternate;
          console.log('进阶', id, Math.floor(director.elapsedSec));
          p.evolveWeapon(evo.from, id, save);
          grab++;
        }
      },
      onCoin: noop,
      onHealRice: noop,
      onMagnetBanner: noop,
      onShockwaveBell: noop,
      onFireWine: noop,
    };
    const dt = 0.05;
    for (let frame = 0; frame < 24000; frame++) {
      const time = frame * dt;
      const t = pickups.activePickups.find((x) => x.kind === 'chest' && Math.hypot(x.x - p.x, x.y - p.y) < 900);
      const x = t ? t.x - p.x : Math.cos(time * 0.5) * 250 - p.x;
      const y = t ? t.y - p.y : Math.sin(time * 0.5) * 250 - p.y;
      const d = Math.hypot(x, y) || 1;
      p.update(dt, { x: x / d, y: y / d, moving: true, facingX: x / d, facingY: y / d }, save, (x, y) => ({
        x,
        y,
      }));
      director.update(dt, p.x, p.y, 640, 360, mgr, waves);
      mgr.update(dt, p.x, p.y, p.radius, onEnemy);
      weapons.update(dt, p, mgr, grid, landmarks, atmosphere, audio, spell);
      pickups.update(dt, p.x, p.y, p.stats.pickupRadius, onPickup);
      if (p.advanceLevel(dt)) {
        const opts = generateLevelUpChoices(p.weapons, p.passives);
        const score = (c: LevelUpChoice) =>
          c.kind === 'weapon'
            ? c.currentLevel > 0
              ? 2 + 0.6 * c.currentLevel
              : 1.75
            : c.kind === 'passive'
              ? p.weapons.has(PASSIVES[c.id as PassiveId].evolvesWeapon) && c.currentLevel === 0
                ? 5
                : 1.25
              : 0;
        opts.sort((a, b) => score(b) - score(a));
        const c = opts[0];
        if (c.kind === 'weapon') p.addOrUpgradeWeapon(c.id as WeaponId, save);
        else if (c.kind === 'passive') p.addOrUpgradePassive(c.id as PassiveId, save);
        else {
          choices++;
          if (!buildAt) buildAt = director.elapsedSec;
          p.heal(45);
        }
      }
      if (frame % 1800 === 0) pickups.magnetizeAllSouls();
      if ((frame + 1) % 4800 === 0)
        console.log(
          '时间',
          Math.round(time),
          '等级',
          p.level,
          '经验',
          Math.floor(gained),
          '击杀',
          mgr.totalRunKills,
          '阵亡',
          deaths,
          [...p.weapons.entries()].map((a) => a.join(' ')).join('/'),
        );
    }
    console.log({
      角色: start,
      进阶次数: grab,
      首次阵亡秒数: Math.round(first) || '未阵亡',
      首次领取补给秒数: Math.round(buildAt) || '无',
      补给次数: choices,
      阵亡次数: deaths,
    });
  }
} finally {
  Math.random = originalRandom;
}
