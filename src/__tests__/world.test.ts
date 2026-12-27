import { describe, expect, it, vi } from 'vitest';
import { Texture } from 'pixi.js';
import type { PixelBaker } from '../art/PixelBaker';
import { EnemyManager, type EnemyInstance } from '../combat/EnemyManager';
import { PickupManager } from '../combat/PickupManager';
import { WaveDirector } from '../combat/WaveDirector';
import { TOTAL_SURVIVAL_SECONDS } from '../config/timeline';
import { SpatialHash } from '../core/SpatialHash';
import { InfiniteMap } from '../world/InfiniteMap';
import { LandmarkManager } from '../world/LandmarkManager';
import { REGIONS, ROADS, regionAt, regionWeights } from '../world/regions';

const baker = { getTexture: () => Texture.WHITE, getWhiteTexture: () => Texture.WHITE } as unknown as PixelBaker;
const monsters = () => new EnemyManager(baker, new SpatialHash<EnemyInstance>(64));
const combat = () => ({ onPlayerHit: vi.fn(), onEnemyKilled: vi.fn(), onBossSummon: vi.fn(), onDangerCue: vi.fn() });
const journey = () => ({ onWatchChanged: vi.fn(), onBannerEvent: vi.fn(), onDawnVictory: vi.fn() });

describe('Three connected regions', () => {
  it('crosses every direct route at walking speed in either direction, even across chunk borders', () => {
    const map = new InfiniteMap(baker);
    for (const r of REGIONS) expect(regionAt(r.x, r.y)).toBe(r);
    for (const road of ROADS) {
      for (const dir of [-1, 1]) {
        for (let i = 0; i <= 512; i++) {
          const d = road.length * (dir === 1 ? i : 512 - i) / 512;
          const x = road.a.x + road.dx * d;
          const y = road.a.y + road.dy * d;
          map.update(x, y);
          const p = map.resolveObstaclePush(x, y, 13);
          if (p.x !== x || p.y !== y) throw new Error('Obstruction on ' + road.a.id + ' at ' + x + ', ' + y);
        }
      }
    }
    map.reset();
    map.update(0, 0);
    expect(map.resolveObstaclePush(0, 0, 13)).toEqual({ x: 0, y: 0 });
  });

  it('blends ambience and spawn weights at the border and junction', () => {
    expect(regionWeights(2048, 0)).toEqual([0.5,0.5,0]);
    const junction = regionWeights(2048, -1182.5);
    expect(junction.reduce((a, b) => a + b)).toBeCloseTo(1);
    for (const w of junction) expect(w).toBeCloseTo(1 / 3, 2);
    expect(Math.abs(regionWeights(2048 - 1, 0)[0] - regionWeights(2048 + 1, 0)[0])).toBeLessThan(0.01);
  });

  it('retains unclaimed sites per region and triggers completion once on return', () => {
    const map = new LandmarkManager(baker);
    const callbacks = { onShrineBlessed: vi.fn(), onSteleTriggered: vi.fn(), onLandmarkSpawned: vi.fn() };
    for (const r of REGIONS) {
      map.update(25, r.x, r.y, 0, callbacks);
      map.update(85, r.x, r.y, 0, callbacks);
      expect(map.getCompassTargets().map(t => t.label)).toEqual(expect.arrayContaining(['土地庙', '镇魔碑']));
    }
    expect(map.landmarks).toHaveLength(6);
    for (let pass = 0; pass < 2; pass++) {
      for (const lm of map.landmarks) map.update(3, lm.x, lm.y, 0, callbacks);
    }
    expect(callbacks.onShrineBlessed).toHaveBeenCalledTimes(3);
    expect(callbacks.onSteleTriggered).toHaveBeenCalledTimes(3);
    map.reset();
    expect(map.landmarks).toEqual([]);
    expect(map.container.children).toEqual([]);
  });
});

describe('Five watches and pursuers', () => {
  it('places the starting group before reinforcements and never duplicates it on a zero-time update', () => {
    const director = new WaveDirector();
    const enemies = monsters();
    for (const dt of [0, 1 / 60, 1 / 60]) director.update(dt, 0, 0, 640, 360, enemies, journey());
    expect(enemies.activeEnemies).toHaveLength(5);
    for (const e of enemies.activeEnemies) expect(Math.hypot(e.x, e.y)).toBeGreaterThan(240);
    expect(enemies.activeEnemies.map(e => e.def.id)).toContain('paper_boy');
  });

  it('announces coincident watch and boss events once, reads the latest guardian and never counts the dawn sweep', () => {
    const director = new WaveDirector();
    const enemies = monsters();
    const cb = journey();
    expect(TOTAL_SURVIVAL_SECONDS).toBe(1200);
    for (let i = 0; i < 1201; i++) director.update(1, 0, 0, 640, 360, enemies, cb);
    expect(director.elapsedSec).toBe(1200);
    expect(cb.onDawnVictory).toHaveBeenCalledOnce();
    expect(cb.onWatchChanged.mock.calls.map(([stage]) => stage.watch)).toEqual([2, 3, 4, 5]);
    expect(cb.onBannerEvent.mock.calls.filter(([title]) => title.includes('纸煞'))).toHaveLength(0);
    expect(enemies.activeEnemies.filter(e => e.def.isBoss)).toHaveLength(5);
    expect(enemies.getActiveBoss()?.def.id).toBe('boss_drought_demon');
    enemies.clearEverythingForDawn();
    expect(enemies.killsByEnemy.boss_drought_demon).toBeUndefined();
    expect(enemies.totalRunKills).toBe(0);
    director.reset();
    expect(director.getStage().watch).toBe(1);
  });

  it('spawns and recycles ordinary enemies outside the camera on wide screens', () => {
    const director = new WaveDirector();
    const enemies = monsters();
    director.elapsedSec = 1; // bypass the five residents of the initial courtyard
    director.update(1, 0, 0, 1240, 540, enemies, journey());
    expect(enemies.activeEnemies.length).toBeGreaterThan(0);
    for (const e of enemies.activeEnemies) expect(Math.abs(e.x) > 1240 || Math.abs(e.y) > 540).toBe(true);
    enemies.update(0.015, 5000, -5000, 13, combat());
    for (const e of enemies.activeEnemies) expect(Math.abs(e.x - 5000) > 1240 || Math.abs(e.y + 5000) > 540).toBe(true);
  });

  it.each(['boss_paper_general', 'boss_ghost_bride', 'boss_green_jiangshi', 'boss_tomb_general', 'boss_drought_demon'] as const)(
    '%s gives a warning before striking and leaves a safe escape', (id) => {
      for (const flee of [false, true]) {
        const enemies = monsters();
        const boss = enemies.spawnEnemy(id, -420, 0);
        boss.aiTimer = 0;
        const cb = combat();
        // React after a quarter of a second and walk below the slowest base speed.
        const step = (frame: number) => {
          const walk = flee ? Math.max(0, (frame - 15) * 2.2) : 0;
          const x = id === 'boss_drought_demon' ? Math.min(walk, 120) : 0;
          const y = id === 'boss_drought_demon' ? 0 : id === 'boss_green_jiangshi' ? walk : Math.min(walk, 75);
          enemies.update(1 / 60, x, y, 13, cb);
        };
        for (let i = 0; i < 60; i++) step(i);
        expect(cb.onDangerCue).toHaveBeenCalledOnce();
        expect(cb.onPlayerHit).not.toHaveBeenCalled();
        expect(cb.onBossSummon).not.toHaveBeenCalled();
        for (let i = 60; i < 250; i++) step(i);
        if (id === 'boss_paper_general') expect(cb.onBossSummon).toHaveBeenCalledTimes(16);
        else if (flee) expect(cb.onPlayerHit).not.toHaveBeenCalled();
        else expect(cb.onPlayerHit).toHaveBeenCalled();
      }
    },
  );

  it('cancels a dead guardian’s hazard and does not inherit its state on pool reuse', () => {
    const enemies = monsters();
    const boss = enemies.spawnEnemy('boss_green_jiangshi', -300, 0);
    const cb = combat();
    const original = boss.spawnId;
    boss.aiTimer = 0;
    enemies.update(0.01, 0, 0, 13, cb);
    enemies.damageEnemy(boss, boss.maxHp, 0, 0, 0);
    enemies.update(0.01, 0, 0, 13, cb);
    const next = enemies.spawnEnemy('paper_boy', 550, 0);
    expect(next.spawnId).not.toBe(original);
    expect(next.airborne).toBe(false);
    for (let i = 0; i < 120; i++) enemies.update(1 / 60, 0, 0, 13, cb);
    expect(cb.onPlayerHit).not.toHaveBeenCalled();
  });
});

describe('Local drops', () => {
  const callbacks = () => ({
    onXp: vi.fn(), onCoin: vi.fn(), onHealRice: vi.fn(), onMagnetBanner: vi.fn(),
    onShockwaveBell: vi.fn(), onFireWine: vi.fn(), onChest: vi.fn(),
  });
  it('conserves summoned XP, leaves the chest in its district, and never merges across regions', () => {
    const drops = new PickupManager(baker);
    const cb = callbacks();
    for (let i = 0; i < 450; i++) drops.spawnSoulGem(-400 - i * 42, 0, 2);
    drops.spawnSoulGem(4096, 5, 2);
    drops.spawnSoulGem(4099, 8, 3);
    drops.spawn('chest', -4100, -100);
    drops.update(1 / 60, 4096, 0, 72, cb);
    expect(cb.onXp).toHaveBeenCalledWith(5);
    drops.magnetizeAllSouls();
    for (let i = 0; i < 300; i++) drops.update(1 / 60, 4096, 0, 72, cb);
    expect(cb.onXp.mock.calls.reduce((v,[xp]) => v + xp, 0)).toBe(905);
    expect(drops.getChestCompassTargets()).toMatchObject([{ x: -4100, y: -100 }]);
    drops.update(1/60, -4100, -100, 72, cb);
    expect(cb.onChest).toHaveBeenCalledOnce();
    expect(drops.activePickups).toHaveLength(0);
  });
  it('collects simultaneous experience before each chest, exactly once', () => {
    const drops = new PickupManager(baker);
    const cb = callbacks();
    drops.spawnSoulGem(0,0,18);
    drops.spawn('chest', 0,0);
    drops.spawn('chest', 0,0);
    for (let i = 0; i < 2; i++) drops.update(1 / 60, 0, 0, 72, cb);
    expect(cb.onXp.mock.invocationCallOrder[0]).toBeLessThan(cb.onChest.mock.invocationCallOrder[0]);
    expect(cb.onChest).toHaveBeenCalledTimes(2);
    expect(drops.getChestCompassTargets()).toHaveLength(0);
  });

  it('stacks identical coins locally, preserves per-drop rounding and releases the cell when a pile moves', () => {
    const drops = new PickupManager(baker);
    const cb = callbacks();
    for (let i = 0; i < 300; i++) drops.spawn('coin', 210 + i % 14, 0, 2);
    expect(drops.activePickups).toHaveLength(1);
    drops.magnetizeAllSouls();
    drops.spawn('coin', 210, 0, 2);
    expect(drops.activePickups).toHaveLength(2);
    for (let i = 0; i < 60; i++) drops.update(1 / 60, 0, 0, 72, cb);
    expect(cb.onCoin.mock.calls.reduce((s,[value]) => s + Math.round(value * 1.3), 0)).toBe(900);
    expect(drops.activePickups).toHaveLength(1);
    drops.reset();
    drops.spawn('coin', 210, 0, 2);
    expect(drops.activePickups).toHaveLength(1);
  });
});
