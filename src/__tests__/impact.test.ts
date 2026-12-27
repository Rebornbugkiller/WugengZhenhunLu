import { Texture } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { ImpactCamera } from '../art/ImpactCamera';
import type { PixelBaker } from '../art/PixelBaker';
import type { AtmosphereRenderer } from '../art/AtmosphereRenderer';
import type { FolkAudioEngine } from '../audio/FolkAudioEngine';
import { EnemyManager, type EnemyInstance } from '../combat/EnemyManager';
import { HIT_KIND, ImpactPainter } from '../combat/ImpactPainter';
import { WEAPONS } from '../config/weapons';
import { SpatialHash } from '../core/SpatialHash';

const baker = { getTexture: () => Texture.WHITE, getWhiteTexture: () => Texture.WHITE } as unknown as PixelBaker;
const frame = { onEnemyKilled: vi.fn(), onBossSummon: vi.fn(), onPlayerHit: vi.fn() };
const monsters = () => new EnemyManager(baker, new SpatialHash<EnemyInstance>());
const quiet = { shakeOffsetX: 0, shakeOffsetY: 0 };

describe('local hit feedback', () => {
  it('retains the strongest direction, decays and clears on restart', () => {
    for (const hz of [30, 60, 120, 144]) {
      const camera = new ImpactCamera();
      camera.kick(20, 0.2, 0, -1);
      camera.kick(1, 0.12, 1, 0);
      const first = camera.update(1 / hz);
      expect(first.shakeOffsetY).toBe(-7);
      expect(Math.abs(first.shakeOffsetX)).toBeLessThan(0.01);
      for (let i = 0; i < hz * 0.2; i++) {
        const d = camera.update(1 / hz);
        expect(Math.hypot(d.shakeOffsetX, d.shakeOffsetY)).toBeLessThanOrEqual(7);
      }
      expect(camera.update(1 / hz)).toEqual(quiet);
      camera.kick(8, 0.2);
      camera.reset();
      expect(camera.update(1 / hz)).toEqual(quiet);
    }
  });
  it('holds a heavy contact pose while collision and knockback advance', () => {
    const enemies = monsters();
    const target = enemies.spawnEnemy('walking_corpse', 110, 0, 4);
    enemies.update(1 / 60, 0, 0, 13, frame);
    const start = target.x;
    enemies.damageEnemy(target, 18, 1, 0, 28, { critical: true });
    enemies.update(1 / 60, 0, 0, 13, frame);
    expect(target.sprite.x).toBeCloseTo(start);
    expect(target.x).toBeGreaterThan(start);
    for (let i = 0; i < 12; i++) enemies.update(1 / 60, 0, 0, 13, frame);
    expect(target.sprite.x).toBeCloseTo(target.x);
    expect(target.sprite.rotation).toBe(0);
  });
  it('never reapplies a death to pooled targets and clears all transient poses', () => {
    const enemies = monsters();
    const a = enemies.spawnEnemy('paper_boy', 72, 0);
    const kill = vi.fn();
    enemies.damageEnemy(a, 100, 1, 0, 20, {}, kill);
    expect(a.sprite.visible).toBe(false);
    expect(enemies.damageEnemy(a, 100, 1, 0, 20, {}, kill)).toBe(0);
    enemies.update(0.016, 0, 0, 13, frame);
    const b = enemies.spawnEnemy('walking_corpse', 164, 0);
    expect(b).toBe(a);
    expect(b.recoil).toBe(0);
    expect(b.sprite.x).toBe(164);
    expect(kill).toHaveBeenCalledTimes(1);
    enemies.reset();
    expect(enemies.enemyContainer.children.flatMap((c) => c.children).every((s) => !s.visible)).toBe(true);
  });
  it('keeps the feedback pool bounded and prioritizes boss kills during a clear', () => {
    const fx = new ImpactPainter();
    const enemies = monsters();
    const e = enemies.spawnEnemy('wandering_soul', 68, 0);
    const boss = enemies.spawnEnemy('boss_ghost_bride', 130, 0);
    const audio = { playEnemyHit: vi.fn() } as unknown as FolkAudioEngine;
    const atmos = { triggerShake: vi.fn() } as unknown as AtmosphereRenderer;
    expect(Object.keys(HIT_KIND).sort()).toEqual(Object.keys(WEAPONS).sort());
    for (let i = 0; i < 90; i++) {
      fx.begin(1 / 60, false);
      for (let j = 0; j < 300; j++) fx.contact(e, 'crimson_sword', true, 1, 0, 0, 0, audio);
      if (i === 2) {
        enemies.damageEnemy(boss, boss.hp, 1, 0, 0);
        fx.contact(boss, 'thunder_law', false, 1, 0, 0, 0, audio);
      }
      fx.finish(atmos);
    }
    expect(fx.container.children.length).toBeLessThan(160);
    expect(atmos.triggerShake).toHaveBeenCalledWith(4.8, 0.23, 1, 0);
    expect(vi.mocked(atmos.triggerShake).mock.calls.length).toBeLessThan(8);
    fx.reset();
    expect(fx.container.children.every((s) => !s.visible)).toBe(true);
  });
});
