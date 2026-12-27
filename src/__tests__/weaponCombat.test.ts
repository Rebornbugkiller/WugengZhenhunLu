import { Texture } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import type { PixelBaker } from '../art/PixelBaker';
import type { AtmosphereRenderer } from '../art/AtmosphereRenderer';
import type { FolkAudioEngine } from '../audio/FolkAudioEngine';
import { EnemyManager, type EnemyInstance } from '../combat/EnemyManager';
import { PlayerEntity, getRequiredXpForLevel } from '../combat/PlayerEntity';
import {
  WeaponSystem,
  generateLevelUpChoices,
  getAvailableEvolutions,
  touchesSector,
  touchesSegment,
} from '../combat/WeaponSystem';
import { EVOLUTIONS, EVOLVED_WEAPON_IDS, WEAPONS, type WeaponId } from '../config/weapons';
import { SaveManager } from '../core/SaveManager';
import { SpatialHash } from '../core/SpatialHash';
import { LandmarkManager } from '../world/LandmarkManager';

const baker = { getTexture: () => Texture.EMPTY, getWhiteTexture: () => Texture.EMPTY } as unknown as PixelBaker;
const quiet = () => {};
const audio = {
  playSwordSlash: quiet,
  playEnemyHit: quiet,
  playTalismanCast: quiet,
  playThunderStrike: quiet,
  playBellChime: quiet,
} as unknown as FolkAudioEngine;
const atmos = { spawnDamageText: quiet, triggerShake: quiet } as unknown as AtmosphereRenderer;

function battlefield(id?: WeaponId) {
  const save = new SaveManager();
  const player = new PlayerEntity(baker, 'lin_jiu', save);
  player.weapons.clear();
  player.weaponOrder.length = 0;
  if (id) player.addOrUpgradeWeapon(id, save);
  const spatial = new SpatialHash<EnemyInstance>();
  const enemies = new EnemyManager(baker, spatial);
  const landmarks = new LandmarkManager(baker);
  const system = new WeaponSystem();
  const kills: EnemyInstance[] = [];
  const step = (frames = 1) => {
    for (let index = 0; index < frames; index++) {
      spatial.clear();
      for (const target of enemies.activeEnemies) spatial.insert(target);
      system.update(1 / 60, player, enemies, spatial, landmarks, atmos, audio, {
        onEnemyKilled: (e) => kills.push(e),
        onPropBroken: quiet,
      });
    }
  };
  return { save, player, system, enemies, step, kills };
}

describe('chest selection + combat', () => {
  it('has two distinct outcomes for each recipe and no colliding icon keys', () => {
    expect(EVOLUTIONS).toHaveLength(8);
    expect(new Set(EVOLVED_WEAPON_IDS).size).toBe(16);
    expect(new Set(Object.values(WEAPONS).map((w) => w.iconKey)).size).toBe(24);
  });

  for (const recipe of EVOLUTIONS) {
    for (const selected of [recipe.to, recipe.alternate]) {
      it('equips, casts, damages and records ' + selected, () => {
        const { player, save, enemies, system, step } = battlefield();
        for (let lv = 1; lv <= 8; lv++) player.addOrUpgradeWeapon(recipe.from, save);
        expect(getAvailableEvolutions(player.weapons, player.passives)).toHaveLength(0);
        player.addOrUpgradePassive(recipe.passive, save);
        expect(getAvailableEvolutions(player.weapons, player.passives)).toEqual([recipe]);
        player.evolveWeapon(recipe.from, selected, save);
        save.recordEvolution(selected);
        // Replaying a stale choice must not change the other slot or grant the other form.
        player.evolveWeapon(recipe.from, selected === recipe.to ? recipe.alternate : recipe.to, save);
        expect(player.weaponOrder).toEqual([selected]);
        expect(player.passives.has(recipe.passive)).toBe(true);
        expect(getAvailableEvolutions(player.weapons, player.passives)).toHaveLength(0);
        expect(save.state.unlockedEvolutions).toEqual([selected]);
        const all = generateLevelUpChoices(player.weapons, player.passives, 25);
        expect(all.find((c) => c.id === recipe.from)).toBeUndefined();
        const target = enemies.spawnEnemy('boss_drought_demon', 68, 0);
        step(10);
        if (selected === 'fuse_wire') player.x = 98;
        step(115);
        expect(target.hp).toBeLessThan(target.maxHp);
        expect(player.damageLedger.get(selected)).toBeGreaterThan(0);
        system.reset();
        expect(system.container.children.every((child) => !child.visible)).toBe(true);
        expect(system.groundContainer.children.every((child) => !child.visible)).toBe(true);
      });
    }
  }

  it('rechecks the next chest against the changed inventory', () => {
    const { player, save } = battlefield();
    for (const r of EVOLUTIONS.slice(0, 2)) {
      for (let lv = 0; lv < 8; lv++) player.addOrUpgradeWeapon(r.from, save);
      player.addOrUpgradePassive(r.passive, save);
    }
    const ready = () => getAvailableEvolutions(player.weapons, player.passives);
    expect(ready()).toHaveLength(2);
    player.evolveWeapon('fire_talisman', 'ember_seal', save);
    expect(ready()).toEqual([EVOLUTIONS[0]]);
    player.evolveWeapon('peach_sword', 'crimson_sword', save);
    expect(ready()).toHaveLength(0);
    expect(player.weaponOrder).toEqual(['crimson_sword', 'ember_seal']);
  });
});

describe('combat geometry and timing', () => {
  it('models grazing hits while rejecting a target behind the visible blade', () => {
    const intersects = (x: number, y: number, radius = 3) =>
      touchesSector({ x, y, radius }, 0, 0, 0, 100, Math.PI / 4);
    expect(intersects(103, 0)).toBe(true);
    expect(intersects(104, 0)).toBe(false);
    expect(intersects(-10, 0)).toBe(false);
    expect(intersects(51, 54)).toBe(true);
    expect(intersects(51, 57)).toBe(false);
    expect(touchesSegment({ x: 26, y: 1, radius: 3 }, 0, 0, 50, 0, 1)).toBe(true);
    expect(touchesSegment({ x: 54, y: 1, radius: 3 }, 0, 0, 50, 0, 1)).toBe(false);
  });
  it('uses the sector for actual player damage and never double-hits overlapping arcs', () => {
    const { enemies, step } = battlefield('peach_sword');
    const front = enemies.spawnEnemy('wandering_soul', 72, 0);
    const side = enemies.spawnEnemy('wandering_soul', 18, 78);
    const back = enemies.spawnEnemy('wandering_soul', -40, 0);
    step(10);
    expect(front.active).toBe(false);
    expect(side.active).toBe(true);
    expect(back.active).toBe(true);
    const echo = battlefield('crimson_sword');
    const enemy = echo.enemies.spawnEnemy('iron_corpse', 70, 70);
    echo.step(10);
    expect(enemy.maxHp - enemy.hp).toBeLessThan(2 * WEAPONS.crimson_sword.levels[0].damage);
  });
  it('homing swords bypass intervening common enemies when a boss is nearby', () => {
    const { enemies, step } = battlefield('sword_rain');
    const guard = enemies.spawnEnemy('paper_boy', 74, 0);
    const boss = enemies.spawnEnemy('boss_paper_general', 220, 0);
    step(32);
    expect(guard.hp).toBe(guard.maxHp);
    expect(boss.hp).toBeLessThan(boss.maxHp);
  });
  it('seals wait for stacks, then explode once with full damage', () => {
    const { enemies, step } = battlefield('ember_seal');
    const boss = enemies.spawnEnemy('boss_paper_general', 110, 0);
    step(60);
    expect(boss.hp).toBe(boss.maxHp);
    step(20);
    expect(boss.maxHp - boss.hp).toBeGreaterThanOrEqual(3 * WEAPONS.ember_seal.levels[0].damage);
  });
  it('stuns a charging bat, but never interrupts an elite or boss', () => {
    const { enemies, step } = battlefield('echo_bell');
    const bat = enemies.spawnEnemy('night_bat', 110, 0, 25);
    const boss = enemies.spawnEnemy('boss_paper_general', 130, 0);
    step(30);
    expect(bat.staggerTimer).toBeGreaterThan(0);
    expect(boss.staggerTimer).toBe(0);
  });
  it('grants protection only while within the ward', () => {
    const { player, step } = battlefield('hearth_ward');
    step(10);
    expect(player.wardActive).toBe(true);
    expect(player.takeDamage(20)).toBe(13);
    player.x = 300;
    step();
    expect(player.wardActive).toBe(false);
  });
  it('the return path can hit the same enemy a second time', () => {
    const { enemies, step } = battlefield('returning_coins');
    const boss = enemies.spawnEnemy('boss_tomb_general', 240, 0);
    step(35);
    const after = boss.hp;
    step(20);
    expect(after).toBeLessThan(boss.maxHp);
    expect(boss.hp).toBeLessThan(after);
  });
  it('does not allow a pending fire seal to follow a recycled target', () => {
    const { enemies, step } = battlefield('ember_seal');
    const ghost = enemies.spawnEnemy('iron_corpse', 110, 0);
    step(10);
    ghost.spawnId += 1;
    ghost.x = 500;
    step(2);
    expect(ghost.hp).toBe(ghost.maxHp);
  });
  it('previewing all 3 upgrades retains an equipped weapon until it is complete', () => {
    const { player } = battlefield('ink_line');
    const rng = vi.fn(() => 0.05);
    const choices = generateLevelUpChoices(player.weapons, player.passives, 3, rng);
    expect(choices.some((c) => c.id === 'ink_line')).toBe(true);
    expect(new Set(choices.map((c) => c.id)).size).toBe(3);
  });
  it('paces complete builds past early waves and spaces out late supply choices', () => {
    const points = (n: number) =>
      Array.from({ length: n }, (_, i) => getRequiredXpForLevel(i + 1)).reduce((a, b) => a + b, 0);
    expect(points(20)).toBeLessThan(1800);
    expect(points(72)).toBeGreaterThan(90000);
    expect(getRequiredXpForLevel(78)).toBeGreaterThan(3 * getRequiredXpForLevel(70));
  });
});
