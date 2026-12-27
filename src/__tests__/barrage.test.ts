import { Texture } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import type { PixelBaker } from '../art/PixelBaker';
import type { AtmosphereRenderer } from '../art/AtmosphereRenderer';
import type { FolkAudioEngine } from '../audio/FolkAudioEngine';
import { STAGES } from '../combat/Barrage';
import { EnemyManager, type EnemyInstance } from '../combat/EnemyManager';
import { PlayerEntity } from '../combat/PlayerEntity';
import { WeaponSystem, type Shot } from '../combat/WeaponSystem';
import { EVOLUTIONS } from '../config/weapons';
import { SaveManager } from '../core/SaveManager';
import { SpatialHash } from '../core/SpatialHash';
import { LandmarkManager } from '../world/LandmarkManager';
import { CHARACTER_LIST, type CharacterId } from '../config/characters';

const baker = { getTexture: () => Texture.WHITE, getWhiteTexture: () => Texture.WHITE } as unknown as PixelBaker;
const quiet = () => {};
const setup = (id: CharacterId, dt = 1 / 60) => {
  const save = new SaveManager();
  const player = new PlayerEntity(baker, id, save);
  const grid = new SpatialHash<EnemyInstance>();
  const enemies = new EnemyManager(baker, grid);
  const landmarks = new LandmarkManager(baker);
  const system = new WeaponSystem();
  const volley = vi.fn();
  const audio = new Proxy({ playBarrage: volley } as unknown as FolkAudioEngine, {
    get: (_, k) => (k === 'playBarrage' ? volley : quiet),
  });
  const camera = vi.fn();
  const atmosphere = { spawnDamageText: quiet, triggerShake: camera } as unknown as AtmosphereRenderer;
  const fields = system as unknown as { shots: Shot[]; cooldowns: Map<string, number> };
  const tick = (frames = 1, onlyInnate = true) => {
    for (let i = 0; i < frames; i++) {
      grid.clear();
      for (const e of enemies.activeEnemies) grid.insert(e);
      // Isolate damage from the innate attack by putting the normal starter on cooldown.
      if (onlyInnate) for (const key of player.weaponOrder) fields.cooldowns.set(key, Infinity);
      system.update(dt, player, enemies, grid, landmarks, atmosphere, audio, {
        onEnemyKilled: quiet,
        onPropBroken: quiet,
      });
    }
  };
  return { save, player, enemies, system, volley, camera, tick, shots: fields.shots };
};

for (const [hero, kind, starter, name] of [
  ['sword_immortal', 'sword', 'coin_sword', '万剑归宗'],
  ['talisman_master', 'talisman', 'fire_talisman', '万符天火'],
] as const)
  describe(hero, () => {
    it('starts unlocked and deals actual long-range damage without a level-up', () => {
      const { save, player, enemies, system, volley, tick } = setup(hero);
      expect(save.state.unlockedCharacters).toContain(hero);
      expect(player.weaponOrder).toEqual([starter]);
      const enemiesAtRange = [0, 2.1, 4.2].map((a) =>
        enemies.spawnEnemy('walking_corpse', 360 * Math.cos(a), 360 * Math.sin(a), 10),
      );
      tick(9);
      expect(system.barrageCount).toBe(3);
      expect(volley).toHaveBeenCalledWith(kind, false);
      expect(system.barrageStatus).toMatchObject({ name, rank: 1 });
      expect(player.damageLedger.size).toBe(0);
      tick(75);
      expect(enemiesAtRange.every((e) => e.hp < e.maxHp)).toBe(true);
      expect(player.damageLedger.get(starter)).toBeGreaterThan(0);
    });
    it('advances in five tiers, preserving charge across the threshold', () => {
      const { player, system, tick } = setup(hero);
      let previous = 0;
      for (const [index, stage] of STAGES.entries()) {
        player.level = stage.level;
        tick();
        expect(system.barrageStatus?.rank).toBe(index + 1);
        expect(system.barrageStatus!.charge).toBeGreaterThan(previous);
        previous = system.barrageStatus!.charge;
        if (index === 4) break;
        player.level = STAGES[index + 1].level - 1;
        tick();
        expect(system.barrageStatus?.rank).toBe(index + 1);
      }
    });
    it.each([20, 60, 120])('fires four interleaved rings at %i Hz and resets fully', (hz) => {
      const { player, system, volley, tick, shots, camera } = setup(hero, 1 / hz);
      player.level = 60;
      tick(Math.floor(7.78 * hz));
      const peak = shots.filter((s) => s.flight?.peak);
      expect(peak.length).toBe(104);
      expect(new Set(peak.map((s) => s.flight?.born)).size).toBe(4);
      expect(
        new Set(peak.map((s) => Math.floor(((Math.atan2(s.vy, s.vx) + Math.PI) * 4) / Math.PI))).size,
      ).toBeGreaterThanOrEqual(8);
      expect(volley.mock.calls.filter((c) => c[1])).toEqual([[kind, true]]);
      expect(camera).not.toHaveBeenCalled();
      system.reset();
      expect(system.barrageStatus).toBeUndefined();
      expect(system.barrageCount).toBe(0);
      expect(system.container.children.every((c) => !c.visible)).toBe(true);
      tick();
      expect(system.barrageStatus!.charge).toBeLessThan(0.01);
    });
    const recipe = EVOLUTIONS.find((r) => r.from === starter)!;
    it.each([recipe.to, recipe.alternate])(
      'keeps the spell and attributes damage to %s after evolution',
      (branch) => {
        const { save, player, system, enemies, tick, shots } = setup(hero);
        for (let i = 1; i < 8; i++) player.addOrUpgradeWeapon(starter, save);
        player.addOrUpgradePassive(recipe.passive, save);
        player.evolveWeapon(starter, branch, save);
        player.level = 60;
        const boss = enemies.spawnEnemy('boss_drought_demon', 320, 0);
        tick(82);
        expect(player.weaponOrder).toEqual([branch]);
        expect(boss.hp).toBeLessThan(boss.maxHp);
        expect(player.damageLedger.get(branch)).toBeGreaterThan(0);
        expect(system.barrageCount).toBeGreaterThan(0);
        expect(shots.every((s) => s.id === branch)).toBe(true);
      },
    );
  });

it('does not grant a spell to returning characters', () => {
  for (const { id } of CHARACTER_LIST.slice(0, 4)) {
    const { system, player, tick, volley } = setup(id);
    player.level = 80;
    tick(32, false);
    expect(system.barrageStatus).toBeUndefined();
    expect(system.barrageCount).toBe(0);
    expect(volley).not.toHaveBeenCalled();
  }
});
it('pierces without a second hit on the same spawn', () => {
  const { player, enemies, tick } = setup('sword_immortal');
  player.stats.critChance = 0;
  const line = [195, 300, 425].map((x) => enemies.spawnEnemy('walking_corpse', x, 0, 8));
  tick(84);
  expect(line.map((e) => e.maxHp - e.hp)).toEqual([12, 12, 12]);
});
it('relays a delayed blast beyond the initial radius, without another projectile', () => {
  const { enemies, tick, shots } = setup('talisman_master');
  const target = enemies.spawnEnemy('iron_corpse', 245, 0, 8);
  const other = enemies.spawnEnemy('iron_corpse', 349, 0, 8);
  tick(10);
  shots.splice(1);
  let steps = 0;
  while (target.hp === target.maxHp && steps++ < 60) tick();
  expect(target.hp).toBeLessThan(target.maxHp);
  expect(other.hp).toBe(other.maxHp);
  tick(6);
  expect(other.hp).toBe(other.maxHp);
  tick(5);
  expect(other.hp).toBeLessThan(other.maxHp);
});
